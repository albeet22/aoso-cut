// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Pure timeline edits used by the smart-cut tools: split a clip at many
 * times, or cut ranges out of it and close the gaps (ripple).
 * Times are timeline ticks.
 */
import { rootOf } from "@/stage/copies";
import { splitAnimationsAtTime } from "@/animation";
import { getSourceSpanAtClipTime, splitRetimeAtClipTime } from "@/retime";
import { rippleShiftElements } from "@/ripple";
import { isRetimableElement, type SceneTracks, type TimelineElement } from "@/timeline";
import { updateTrackInSceneTracks } from "@/timeline/track-element-update";
import {
	withEndLookOf,
	withoutEndLook,
	withoutStartLook,
	withStartLookOf,
} from "@/timeline/split-look";
import { generateUUID } from "@/utils/id";
import { type MediaTime, roundMediaTime } from "@/wasm";

/** Splits one clip in two at `time` (same maths as the Split command). */
export function splitElementAt<T extends TimelineElement>(
	element: T,
	time: number,
	newId: string = generateUUID(),
): [T, T] | null {
	const start = element.startTime as number;
	const end = start + (element.duration as number);
	if (time <= start || time >= end) return null;
	const leftDuration = roundMediaTime({ time: time - start });
	const rightDuration = roundMediaTime({ time: (element.duration as number) - leftDuration });
	const retime = isRetimableElement(element) ? element.retime : undefined;
	const leftSpan = roundMediaTime({ time: getSourceSpanAtClipTime({ clipTime: leftDuration, retime }) });
	const totalSpan = roundMediaTime({ time: getSourceSpanAtClipTime({ clipTime: element.duration, retime }) });
	const rightSpan = totalSpan - leftSpan;
	const { left: leftRetime, right: rightRetime } = splitRetimeAtClipTime({
		retime,
		leftSourceSpan: leftSpan,
		totalSourceSpan: totalSpan,
	});
	const { leftAnimations, rightAnimations } = splitAnimationsAtTime({
		animations: element.animations,
		splitTime: leftDuration,
		shouldIncludeSplitBoundary: true,
	});
	const left = {
		...withoutEndLook(element),
		duration: leftDuration,
		trimEnd: ((element.trimEnd as number) + rightSpan) as MediaTime,
		animations: leftAnimations,
		...(leftRetime !== undefined ? { retime: leftRetime } : {}),
	} as T;
	const right = {
		...withoutStartLook(element),
		id: newId,
		startTime: roundMediaTime({ time }),
		duration: rightDuration,
		trimStart: ((element.trimStart as number) + leftSpan) as MediaTime,
		animations: rightAnimations,
		...(rightRetime !== undefined ? { retime: rightRetime } : {}),
	} as T;
	return [left, right];
}

/** Sorted, merged, clipped to [lo, hi], dropping pieces shorter than `minLength`. */
export function normaliseRanges(
	ranges: Array<[number, number]>,
	lo: number,
	hi: number,
	minLength = 1,
): Array<[number, number]> {
	const clipped = ranges
		.map(([a, b]) => [Math.max(lo, Math.min(a, b)), Math.min(hi, Math.max(a, b))] as [number, number])
		.filter(([a, b]) => b - a >= minLength)
		.sort((x, y) => x[0] - y[0]);
	const merged: Array<[number, number]> = [];
	for (const range of clipped) {
		const last = merged[merged.length - 1];
		if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
		else merged.push([range[0], range[1]]);
	}
	return merged;
}

function findElement(tracks: SceneTracks, trackId: string, elementId: string): TimelineElement | undefined {
	const track = [tracks.main, ...tracks.overlay, ...tracks.audio].find((t) => t.id === trackId);
	return (track?.elements as TimelineElement[] | undefined)?.find((e) => e.id === elementId);
}

/** Splits a clip at every time inside it. Returns the new tracks and how many cuts were made. */
export function splitAtTimes(
	tracks: SceneTracks,
	trackId: string,
	elementId: string,
	times: number[],
): { tracks: SceneTracks; cuts: number } {
	const element = findElement(tracks, trackId, elementId);
	if (!element) return { tracks, cuts: 0 };
	const pieces: TimelineElement[] = [];
	let rest: TimelineElement = element;
	for (const time of [...new Set(times)].sort((a, b) => a - b)) {
		const halves = splitElementAt(rest, time);
		if (!halves) continue;
		pieces.push(halves[0]);
		rest = halves[1];
	}
	if (pieces.length === 0) return { tracks, cuts: 0 };
	pieces.push(rest);
	const next = updateTrackInSceneTracks({
		tracks,
		trackId,
		update: (track) =>
			({
				...track,
				elements: (track.elements as TimelineElement[]).flatMap((e) => (e.id === elementId ? pieces : [e])),
			}) as typeof track,
	});
	return { tracks: next, cuts: pieces.length - 1 };
}

/**
 * Cuts the given timeline ranges out of one clip and pulls everything after
 * each cut on the same track to the left. Returns the removed length in ticks.
 */
export function removeRanges(
	tracks: SceneTracks,
	trackId: string,
	elementId: string,
	ranges: Array<[number, number]>,
): { tracks: SceneTracks; removed: number; cuts: number } {
	const element = findElement(tracks, trackId, elementId);
	if (!element) return { tracks, removed: 0, cuts: 0 };
	const start = element.startTime as number;
	const end = start + (element.duration as number);
	const clean = normaliseRanges(ranges, start, end, 1);
	if (clean.length === 0) return { tracks, removed: 0, cuts: 0 };

	// Kept pieces, left to right, before closing the gaps.
	const kept: TimelineElement[] = [];
	let rest: TimelineElement | null = element;
	for (const [a, b] of clean) {
		if (!rest) break;
		const atA: [TimelineElement, TimelineElement] | null = splitElementAt(rest, a);
		let middle: TimelineElement;
		if (atA) {
			kept.push(atA[0]);
			middle = atA[1];
		} else middle = rest;
		const atB: [TimelineElement, TimelineElement] | null = splitElementAt(middle, b);
		rest = atB ? atB[1] : null;
	}
	if (rest) kept.push(rest);

	// Close the gaps: everything after a removed range moves left by its length.
	const shiftAt = (time: number) => clean.reduce((sum, [a, b]) => (b <= time ? sum + (b - a) : sum), 0);
	const placed = kept.map((piece, index) => {
		// The first piece still opens the clip and the last one still closes it,
		// even when its very start or end was cut away.
		let look: TimelineElement = piece;
		if (index === 0) look = withStartLookOf(look, element);
		if (index === kept.length - 1) look = withEndLookOf(look, element);
		return {
			...look,
			startTime: roundMediaTime({ time: (piece.startTime as number) - shiftAt(piece.startTime as number) }),
		};
	}) as TimelineElement[];
	const removed = clean.reduce((sum, [a, b]) => sum + (b - a), 0);

	const next = updateTrackInSceneTracks({
		tracks,
		trackId,
		update: (track) => {
			const others = (track.elements as TimelineElement[]).filter((e) => e.id !== elementId);
			let shifted = others;
			for (const [a, b] of [...clean].reverse()) {
				shifted = rippleShiftElements({ elements: shifted, afterTime: b, shiftAmount: b - a });
			}
			const elements = [...shifted, ...placed].sort((x, y) => (x.startTime as number) - (y.startTime as number));
			return { ...track, elements: elements.map((e) => ({ ...e, startTime: roundMediaTime({ time: e.startTime }) })) } as typeof track;
		},
	});
	return { tracks: next, removed, cuts: clean.length };
}

/**
 * Replaces a clip with copies of itself played one after another. Each
 * entry is a patch for that copy (`null` = an exact copy). The first copy
 * keeps the clip's id; later clips on the track move right to make room.
 */
export function sequenceClip(
	tracks: SceneTracks,
	trackId: string,
	elementId: string,
	copies: Array<Partial<TimelineElement> | null>,
): { tracks: SceneTracks; added: number } {
	const element = findElement(tracks, trackId, elementId);
	if (!element || copies.length < 2) return { tracks, added: 0 };
	const start = element.startTime as number;
	const length = element.duration as number;
	const end = start + length;
	const pieces = copies.map((patch, index) => {
		let look: TimelineElement = element;
		if (index > 0) look = withoutStartLook(look);
		if (index < copies.length - 1) look = withoutEndLook(look);
		return {
			...look,
			...(patch ?? {}),
			id: index === 0 ? element.id : generateUUID(),
			...(index > 0 && { pieceOf: rootOf(element) }),
			startTime: roundMediaTime({ time: start + index * length }),
			duration: element.duration,
		} as TimelineElement;
	});
	const extra = (copies.length - 1) * length;
	const next = updateTrackInSceneTracks({
		tracks,
		trackId,
		update: (track) => {
			const others = rippleShiftElements({
				elements: (track.elements as TimelineElement[]).filter((e) => e.id !== elementId),
				afterTime: end - 1,
				shiftAmount: -extra,
			});
			const elements = [...others, ...pieces].sort((x, y) => (x.startTime as number) - (y.startTime as number));
			return { ...track, elements } as typeof track;
		},
	});
	return { tracks: next, added: copies.length - 1 };
}
