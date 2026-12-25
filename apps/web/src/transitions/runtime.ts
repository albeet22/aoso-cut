// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { TICKS_PER_SECOND } from "@/wasm";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import {
	getTransitionDefinition,
	MAX_TRANSITION_DURATION,
	MIN_TRANSITION_DURATION,
	type TransitionDefinition,
	type TransitionFrame,
} from "./definitions";
import { behindAt } from "./gaps";

/** One side of a transition, attached to a render node (times in ticks). */
export interface NodeTransitionSide {
	role: "in" | "out";
	definition: TransitionDefinition;
	windowStart: number;
	windowEnd: number;
}

const VISUAL_TYPES = new Set(["video", "image", "sticker", "graphic"]);
/** Clips closer than this are treated as touching (half a frame at 30fps). */
const ADJACENT_TOLERANCE_SECONDS = 1 / 60;

export function clampTransitionSeconds(seconds: number): number {
	if (!Number.isFinite(seconds)) return MIN_TRANSITION_DURATION;
	return Math.min(MAX_TRANSITION_DURATION, Math.max(MIN_TRANSITION_DURATION, seconds));
}

/** Find the clip that ends where `element` starts, on the same track. */
export function findPreviousAdjacent({
	track,
	element,
}: {
	track: TimelineTrack;
	element: TimelineElement;
}): TimelineElement | null {
	const tolerance = ADJACENT_TOLERANCE_SECONDS * TICKS_PER_SECOND;
	let best: TimelineElement | null = null;
	for (const other of track.elements as TimelineElement[]) {
		if (other.id === element.id || !VISUAL_TYPES.has(other.type)) continue;
		if ("hidden" in other && other.hidden) continue;
		const end = other.startTime + other.duration;
		if (Math.abs(end - element.startTime) <= tolerance) {
			if (!best || other.startTime > best.startTime) best = other;
		}
	}
	return best;
}

/**
 * Work out the transition windows for every clip on a track.
 * Returns element id -> sides (a clip can have an "in" and an "out").
 */
/**
 * Every cut on a track at once: each visual clip with the clip that ends
 * where it starts (the same answer as findPreviousAdjacent, in n log n).
 */
export function findTrackCuts(track: TimelineTrack): Array<{ element: TimelineElement; previous: TimelineElement }> {
	const tolerance = ADJACENT_TOLERANCE_SECONDS * TICKS_PER_SECOND;
	const visual = (track.elements as TimelineElement[]).filter((e) => VISUAL_TYPES.has(e.type));
	const enders = visual
		.filter((e) => !("hidden" in e && e.hidden))
		.map((e) => ({ end: e.startTime + e.duration, element: e }))
		.sort((a, b) => a.end - b.end);
	const cuts: Array<{ element: TimelineElement; previous: TimelineElement }> = [];
	for (const element of visual) {
		// First clip ending at or after start - tolerance.
		let lo = 0;
		let hi = enders.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (enders[mid].end < element.startTime - tolerance) lo = mid + 1;
			else hi = mid;
		}
		let best: TimelineElement | null = null;
		for (let i = lo; i < enders.length && enders[i].end <= element.startTime + tolerance; i++) {
			const other = enders[i].element;
			if (other.id === element.id) continue;
			if (!best || other.startTime > best.startTime) best = other;
		}
		if (best) cuts.push({ element, previous: best });
	}
	return cuts;
}

export function buildTrackTransitions({
	track,
}: {
	track: TimelineTrack;
}): Map<string, NodeTransitionSide[]> {
	const result = new Map<string, NodeTransitionSide[]>();
	const push = (id: string, side: NodeTransitionSide) => {
		const list = result.get(id) ?? [];
		list.push(side);
		result.set(id, list);
	};

	for (const element of track.elements as TimelineElement[]) {
		const instance = element.transitionIn;
		if (!instance || !VISUAL_TYPES.has(element.type)) continue;
		if ("hidden" in element && element.hidden) continue;
		const definition = getTransitionDefinition(instance.type);
		if (!definition) continue;

		const previous = findPreviousAdjacent({ track, element });
		let ticks = clampTransitionSeconds(instance.duration) * TICKS_PER_SECOND;
		ticks = Math.min(ticks, element.duration);
		if (previous) ticks = Math.min(ticks, previous.duration);
		if (ticks <= 0) continue;

		const cut = element.startTime;
		if (previous) {
			const windowStart = cut - ticks / 2;
			const windowEnd = cut + ticks / 2;
			push(previous.id, { role: "out", definition, windowStart, windowEnd });
			push(element.id, { role: "in", definition, windowStart, windowEnd });
		} else {
			// Nothing before it: transition in over the background.
			push(element.id, {
				role: "in",
				definition,
				windowStart: cut,
				windowEnd: cut + ticks,
			});
		}
	}
	return result;
}

export function mergeFrames(a: TransitionFrame, b: TransitionFrame): TransitionFrame {
	return {
		dx: (a.dx ?? 0) + (b.dx ?? 0),
		dy: (a.dy ?? 0) + (b.dy ?? 0),
		scale: (a.scale ?? 1) * (b.scale ?? 1),
		scaleX: (a.scaleX ?? 1) * (b.scaleX ?? 1),
		scaleY: (a.scaleY ?? 1) * (b.scaleY ?? 1),
		rotate: (a.rotate ?? 0) + (b.rotate ?? 0),
		turnX: (a.turnX ?? 0) + (b.turnX ?? 0),
		turnY: (a.turnY ?? 0) + (b.turnY ?? 0),
		away: (a.away ?? 0) + (b.away ?? 0),
		awayDown: (a.awayDown ?? 0) + (b.awayDown ?? 0),
		oneSided: a.oneSided || b.oneSided,
		opacity: (a.opacity ?? 1) * (b.opacity ?? 1),
		blurX: Math.max(a.blurX ?? 0, b.blurX ?? 0),
		blurY: Math.max(a.blurY ?? 0, b.blurY ?? 0),
		mask: b.mask ?? a.mask,
		overlay: b.overlay ?? a.overlay,
	};
}

export interface ClipTransitionState {
	/** Time inside the clip to sample (clamped while outside the clip). */
	clipTime: number;
	frame: TransitionFrame | null;
	/** How strongly a soft copy of this clip shows behind the transition (see gaps.ts). */
	behind: number;
}

/**
 * Decide whether a clip is drawn at `time` and how. Returns null when the
 * clip is not visible at all.
 */
export function resolveClipTransition({
	time,
	timeOffset,
	duration,
	sides,
}: {
	time: number;
	timeOffset: number;
	duration: number;
	sides: NodeTransitionSide[] | undefined;
}): ClipTransitionState | null {
	const clipTime = time - timeOffset;
	const inside = clipTime >= 0 && clipTime < duration;
	let frame: TransitionFrame | null = null;
	let inWindow = false;
	let behind = 0;

	for (const side of sides ?? []) {
		if (time < side.windowStart || time >= side.windowEnd) continue;
		inWindow = true;
		const p = (time - side.windowStart) / (side.windowEnd - side.windowStart);
		const sideFrame =
			side.role === "in" ? side.definition.incoming(p) : side.definition.outgoing(p);
		frame = frame ? mergeFrames(frame, sideFrame) : sideFrame;
		if (side.role === "out") behind = behindAt(side.definition, p);
	}

	if (!inside && !inWindow) return null;

	// Hold the first / last frame while drawn outside the clip's own range.
	const lastTick = Math.max(0, duration - 1);
	const clamped = Math.min(lastTick, Math.max(0, clipTime));
	return { clipTime: clamped, frame, behind };
}
