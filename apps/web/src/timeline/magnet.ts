// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The magnetic main track (pure, tested). Clips on it hold together: a clip
 * dropped between two others goes in between, and taking footage out closes
 * the gap. Titles, stickers, effects and sounds laid over a clip travel with
 * it, so nothing gets out of step.
 *
 * Gaps that were already there stay: only space the edit itself opened closes.
 */
import { getClipTimeAtSourceTime, getSourceTimeAtClipTime } from "@/retime";
import { generateUUID } from "@/utils/id";
import { roundMediaTime, TICKS_PER_SECOND } from "@/wasm";
import { isRetimableElement } from "./element-utils";
import type { SceneTracks, TimelineElement, TimelineTrack } from "./types";

interface Span {
	start: number;
	end: number;
}

/** An overlay may stick out of its clip this much and still belong to it. */
const BELONGS_SLACK = 0.5 * TICKS_PER_SECOND;

const spanOf = (element: TimelineElement): Span => ({
	start: element.startTime,
	end: element.startTime + element.duration,
});
const byStart = (a: TimelineElement, b: TimelineElement) => a.startTime - b.startTime;
const at = <T extends TimelineElement>(element: T, start: number): T =>
	start === element.startTime ? element : { ...element, startTime: roundMediaTime({ time: Math.max(0, start) }) };

const endOf = (elements: TimelineElement[]) =>
	elements.reduce((end, element) => Math.max(end, element.startTime + element.duration), 0);

/** Captions made from speech say what the footage under them says. */
export function isCaptionClip(element: TimelineElement): boolean {
	return element.type === "text" && /^Caption \d+$/.test(element.name);
}

// ------------------------------------------------------------------ gaps

/** The parts of `before` that nothing in `after` covers. */
export function vacatedSpans(before: Span[], after: Span[]): Span[] {
	let left = [...before].sort((a, b) => a.start - b.start);
	for (const cover of after) {
		left = left.flatMap((span) => {
			if (cover.end <= span.start || cover.start >= span.end) return [span];
			const parts: Span[] = [];
			if (cover.start > span.start) parts.push({ start: span.start, end: cover.start });
			if (cover.end < span.end) parts.push({ start: cover.end, end: span.end });
			return parts;
		});
	}
	const merged: Span[] = [];
	for (const span of left) {
		const last = merged[merged.length - 1];
		if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
		else merged.push({ ...span });
	}
	return merged.filter((span) => span.end > span.start);
}

/**
 * Where the picture seen at `time` before the edit is afterwards, on the main
 * track: through moves, trims, splits, a freeze frame or a change of speed.
 * Null when there was no clip there; "gone" when that footage was cut away.
 */
function footageAt({
	time,
	beforeMain,
	afterMain,
}: {
	time: number;
	beforeMain: TimelineElement[];
	afterMain: TimelineElement[];
}): number | "gone" | null {
	const host = beforeMain.find((element) => time >= element.startTime && time < element.startTime + element.duration);
	if (!host) return null;
	const known = new Set(beforeMain.map((element) => element.id));
	const source = host.trimStart + getSourceTimeAtClipTime({ clipTime: time - host.startTime, retime: retimeOf(host) });
	const now = afterMain.find((element) => {
		const isPiece = element.id === host.id || (!known.has(element.id) && mediaOf(element) === mediaOf(host));
		if (!isPiece) return false;
		const span = getSourceTimeAtClipTime({ clipTime: element.duration, retime: retimeOf(element) });
		return source >= element.trimStart - 1 && source < element.trimStart + span;
	});
	if (!now) return "gone";
	return (
		now.startTime + getClipTimeAtSourceTime({ sourceTime: Math.max(0, source - now.trimStart), retime: retimeOf(now) })
	);
}

const retimeOf = (element: TimelineElement) => (isRetimableElement(element) ? element.retime : undefined);
const mediaOf = (element: TimelineElement) => ("mediaId" in element ? element.mediaId : null);

/**
 * After an edit: closes the space it opened on the main track and moves what
 * lies over the clips along. Returns `after` itself when there is nothing to do.
 */
export function settleMainTrack({
	before,
	after,
}: {
	before: SceneTracks;
	after: SceneTracks;
}): SceneTracks {
	if (before.main === after.main || before.main.id !== after.main.id || after.main.locked) return after;
	const beforeMain = before.main.elements as TimelineElement[];
	const afterMain = after.main.elements as TimelineElement[];

	const gaps = vacatedSpans(beforeMain.map(spanOf), afterMain.map(spanOf));
	const grewBy = Math.max(0, endOf(afterMain) - endOf(beforeMain));
	const isShifted = beforeMain.some((element) => afterMain.find((now) => now.id === element.id)?.startTime !== element.startTime);
	const isRetimed = beforeMain.some((element) => {
		const now = afterMain.find((item) => item.id === element.id);
		return now !== undefined && retimeOf(now) !== retimeOf(element);
	});
	if (gaps.length === 0 && grewBy === 0 && !isShifted && !isRetimed) return after;

	const closedBefore = (time: number) =>
		gaps.reduce((sum, gap) => sum + Math.max(0, Math.min(time, gap.end) - gap.start), 0);
	const main = {
		...after.main,
		elements: afterMain.map((element) => at(element, element.startTime - closedBefore(element.startTime))),
	} as SceneTracks["main"];

	// Clips the edit itself placed (or changed) are where the person put them.
	const untouched = new Set<TimelineElement>(
		[...before.overlay, ...before.audio].flatMap((track) => track.elements as TimelineElement[]),
	);
	const follow = (element: TimelineElement): TimelineElement | null => {
		if (!untouched.has(element)) return element;
		const place = footageAt({ time: element.startTime, beforeMain, afterMain });
		if (place === "gone" && isCaptionClip(element)) {
			// Speech that was cut out takes its captions with it.
			const last = footageAt({ time: element.startTime + element.duration - 1, beforeMain, afterMain });
			if (last === "gone") return null;
		}
		const start =
			place === null
				? element.startTime + (element.startTime >= endOf(beforeMain) ? grewBy : 0)
				: place === "gone"
					? element.startTime
					: place;
		return at(element, start - closedBefore(start));
	};
	return mapOthers({ tracks: { ...after, main }, update: follow });
}

// ----------------------------------------------------------------- insert

/**
 * Where a clip dropped at `time` goes in: before the first clip whose middle
 * is later. Also gives the cut's time, for the marker.
 */
export function insertionPoint({
	main,
	time,
	movingIds = new Set(),
}: {
	main: SceneTracks["main"];
	time: number;
	movingIds?: Set<string>;
}): { index: number; time: number } {
	const rest = (main.elements as TimelineElement[]).filter((element) => !movingIds.has(element.id)).sort(byStart);
	const index = rest.filter((element) => element.startTime + element.duration / 2 < time).length;
	const previous = rest[index - 1];
	return { index, time: previous ? previous.startTime + previous.duration : 0 };
}

/**
 * Puts clips on the main track at a cut and makes room for them. `movingIds`
 * are clips already on the timeline (from any track); `added` are new ones.
 */
export function insertIntoMain({
	tracks,
	time,
	movingIds = [],
	added = [],
}: {
	tracks: SceneTracks;
	time: number;
	movingIds?: string[];
	added?: TimelineElement[];
}): SceneTracks {
	const moving = new Set(movingIds);
	const all = [...tracks.overlay, tracks.main, ...tracks.audio].flatMap((track) => track.elements as TimelineElement[]);
	const beforeMain = [...(tracks.main.elements as TimelineElement[])].sort(byStart);
	const incoming = [...all.filter((element) => moving.has(element.id)).sort(byStart), ...added];
	if (incoming.length === 0) return tracks;

	const { index } = insertionPoint({ main: tracks.main, time, movingIds: moving });
	// The rest, with the places of the moving clips closed.
	const taken = beforeMain.filter((element) => moving.has(element.id));
	const rest = beforeMain
		.filter((element) => !moving.has(element.id))
		.map((element) =>
			at(
				element,
				element.startTime -
					taken.reduce((sum, gone) => (gone.startTime < element.startTime ? sum + gone.duration : sum), 0),
			),
		);

	const previous = rest[index - 1];
	let cursor = previous ? previous.startTime + previous.duration : 0;
	const placed = incoming.map((element) => {
		const next = at(element, cursor);
		cursor = next.startTime + next.duration;
		return next;
	});
	const push = Math.max(0, cursor - (rest[index]?.startTime ?? cursor));
	const elements = [
		...rest.slice(0, index),
		...placed,
		...rest.slice(index).map((element) => at(element, element.startTime + push)),
	];

	const shiftOf = new Map(
		elements.flatMap((element) => {
			const old = beforeMain.find((item) => item.id === element.id);
			return old ? [[element.id, element.startTime - old.startTime] as const] : [];
		}),
	);
	const clipAt = (position: number) =>
		beforeMain.find((element) => position >= element.startTime && position < element.startTime + element.duration);
	const follow = (element: TimelineElement): TimelineElement => {
		const host = clipAt(element.startTime);
		if (!host) return element;
		const shift = shiftOf.get(host.id) ?? 0;
		if (shift === 0) return element;
		const end = element.startTime + element.duration;
		const belongs = end <= host.startTime + host.duration + BELONGS_SLACK;
		// A long title or song over several clips moves only if they all move the same way.
		const last = clipAt(end - 1);
		if (!belongs && last && shiftOf.get(last.id) !== shift) return element;
		return at(element, element.startTime + shift);
	};

	const without = <T extends TimelineTrack>(track: T): T =>
		(track.elements as TimelineElement[]).some((element) => moving.has(element.id))
			? { ...track, elements: (track.elements as TimelineElement[]).filter((element) => !moving.has(element.id)) }
			: track;
	return mapOthers({
		tracks: {
			overlay: tracks.overlay.map((track) => without(track)).filter((track) => track.elements.length > 0),
			main: { ...tracks.main, elements } as SceneTracks["main"],
			audio: tracks.audio.map((track) => without(track)).filter((track) => track.elements.length > 0),
		},
		update: follow,
	});
}

// ------------------------------------------------------------------ tracks

/** Updates every clip off the main track; clips that now collide get a track of their own. */
function mapOthers({
	tracks,
	update,
}: {
	tracks: SceneTracks;
	update: (element: TimelineElement) => TimelineElement | null;
}): SceneTracks {
	const run = <T extends TimelineTrack>(track: T): T[] => {
		if (track.locked) return [track];
		const old = track.elements as TimelineElement[];
		const next = old.map(update);
		if (next.every((element, i) => element === old[i])) return [track];
		const rows = withoutCollisions(next.filter((element): element is TimelineElement => element !== null));
		return rows.map((elements, i) =>
			i === 0 ? { ...track, elements } : { ...track, id: generateUUID(), elements },
		);
	};
	return {
		main: tracks.main,
		// A clip that has to give way goes above, so it stays visible.
		overlay: tracks.overlay.flatMap((track) => run(track).reverse()),
		audio: tracks.audio.flatMap((track) => run(track)),
	};
}

/** Spreads clips over as few rows as needed so none overlap. The first row keeps the earliest ones. */
export function withoutCollisions(elements: TimelineElement[]): TimelineElement[][] {
	const rows: Array<{ end: number; elements: TimelineElement[] }> = [{ end: 0, elements: [] }];
	for (const element of [...elements].sort(byStart)) {
		let row = rows.find((item) => element.startTime >= item.end);
		if (!row) {
			row = { end: 0, elements: [] };
			rows.push(row);
		}
		row.elements.push(element);
		row.end = element.startTime + element.duration;
	}
	return rows.map((row) => row.elements);
}

