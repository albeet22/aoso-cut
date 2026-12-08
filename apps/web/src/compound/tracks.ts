// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Compound clips: several clips rendered into one video clip on the main
 * track. The originals are kept inside the new clip so "Split compound"
 * puts them back exactly as they were. These are the pure track edits.
 */
import type { SceneTracks, TimelineElement, TimelineTrack, VideoElement } from "@/timeline";

export interface CompoundItem {
	trackId: string;
	element: TimelineElement;
}

export interface CompoundInfo {
	/** Timeline start of the range when the compound was made (ticks). */
	originStart: number;
	items: CompoundItem[];
}

export type SelectionRef = { trackId: string; elementId: string };

function allTracks(tracks: SceneTracks): TimelineTrack[] {
	return [...tracks.overlay, tracks.main, ...tracks.audio];
}

/** Why the selection can't become a compound clip, or null when it can. */
export function compoundProblem(tracks: SceneTracks, selection: SelectionRef[]): string | null {
	if (selection.length < 2) return "Select two or more clips";
	const selected = new Set(selection.map((s) => s.elementId));
	const mainSelected = tracks.main.elements.filter((e) => selected.has(e.id));
	if (mainSelected.length === 0) return "Include at least one clip from the main track";
	const range = selectionRange(tracks, selection);
	if (!range) return "Select two or more clips";
	const blocking = tracks.main.elements.some(
		(e) => !selected.has(e.id) && e.startTime < range.end && e.startTime + e.duration > range.start,
	);
	if (blocking) return "Select every main-track clip inside the range";
	return null;
}

export function selectionRange(tracks: SceneTracks, selection: SelectionRef[]): { start: number; end: number } | null {
	const selected = new Set(selection.map((s) => s.elementId));
	let start = Number.POSITIVE_INFINITY;
	let end = Number.NEGATIVE_INFINITY;
	for (const track of allTracks(tracks)) {
		for (const element of track.elements as TimelineElement[]) {
			if (!selected.has(element.id)) continue;
			start = Math.min(start, element.startTime);
			end = Math.max(end, element.startTime + element.duration);
		}
	}
	return Number.isFinite(start) && end > start ? { start, end } : null;
}

/** Only the selected clips, moved so the range starts at 0 (for rendering). */
export function tracksForRender(tracks: SceneTracks, selection: SelectionRef[], start: number): SceneTracks {
	const selected = new Set(selection.map((s) => s.elementId));
	const keep = <T extends TimelineTrack>(track: T): T =>
		({
			...track,
			elements: (track.elements as TimelineElement[])
				.filter((e) => selected.has(e.id))
				.map((e) => ({ ...e, startTime: e.startTime - start })),
		}) as T;
	return {
		overlay: tracks.overlay.map(keep).filter((t) => t.elements.length > 0),
		main: keep(tracks.main),
		audio: tracks.audio.map(keep).filter((t) => t.elements.length > 0),
	};
}

/** Tracks with the selected clips replaced by the compound clip. */
export function replaceWithCompound(
	tracks: SceneTracks,
	selection: SelectionRef[],
	compound: VideoElement,
): SceneTracks {
	const selected = new Set(selection.map((s) => s.elementId));
	const strip = <T extends TimelineTrack>(track: T): T =>
		({ ...track, elements: (track.elements as TimelineElement[]).filter((e) => !selected.has(e.id)) }) as T;
	const main = strip(tracks.main);
	main.elements = [...main.elements, compound].sort((a, b) => a.startTime - b.startTime);
	return { overlay: tracks.overlay.map(strip), main, audio: tracks.audio.map(strip) };
}

/** The originals saved inside a compound clip. */
export function collectItems(tracks: SceneTracks, selection: SelectionRef[]): CompoundItem[] {
	const selected = new Set(selection.map((s) => s.elementId));
	const items: CompoundItem[] = [];
	for (const track of allTracks(tracks)) {
		for (const element of track.elements as TimelineElement[]) {
			if (selected.has(element.id)) items.push({ trackId: track.id, element });
		}
	}
	return items;
}

/**
 * Tracks with the compound clip taken out and its originals back in place
 * (moved by however far the compound was moved). Items whose track no
 * longer exists, or whose place is now taken, come back in `leftovers`.
 */
export function restoreCompound(
	tracks: SceneTracks,
	compound: VideoElement & { compound: CompoundInfo },
): { tracks: SceneTracks; leftovers: TimelineElement[] } {
	const shift = compound.startTime - compound.compound.originStart;
	const byTrack = new Map<string, TimelineElement[]>();
	const leftovers: TimelineElement[] = [];
	const known = new Set(allTracks(tracks).map((t) => t.id));
	for (const item of compound.compound.items) {
		const element = { ...item.element, startTime: item.element.startTime + shift } as TimelineElement;
		if (!known.has(item.trackId)) {
			leftovers.push(element);
			continue;
		}
		const list = byTrack.get(item.trackId) ?? [];
		list.push(element);
		byTrack.set(item.trackId, list);
	}
	const put = <T extends TimelineTrack>(track: T): T => {
		const base = (track.elements as TimelineElement[]).filter((e) => e.id !== compound.id);
		const incoming = byTrack.get(track.id) ?? [];
		const fits: TimelineElement[] = [];
		for (const element of incoming) {
			const clash = base.some(
				(e) => e.startTime < element.startTime + element.duration && e.startTime + e.duration > element.startTime,
			);
			if (clash) leftovers.push(element);
			else fits.push(element);
		}
		return { ...track, elements: [...base, ...fits].sort((a, b) => a.startTime - b.startTime) } as T;
	};
	return {
		tracks: { overlay: tracks.overlay.map(put), main: put(tracks.main), audio: tracks.audio.map(put) },
		leftovers,
	};
}
