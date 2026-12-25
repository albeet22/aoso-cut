// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { SceneTracks, TimelineElement } from "@/timeline";

/** The clip this one was once cut from, or itself: what links to that clip means every piece of it. */
export function rootOf(element: Pick<TimelineElement, "id" | "pieceOf">): string {
	return element.pieceOf ?? element.id;
}

/**
 * After clips were copied together, the copies hang on each other the way the
 * originals did. A clip copied on its own stays with what it hung on.
 */
export function relinkCopies(tracks: SceneTracks, copies: ReadonlyMap<string, string>): SceneTracks {
	if (copies.size === 0) return tracks;
	const isCopy = new Set(copies.values());
	const fix = (element: TimelineElement): TimelineElement => {
		if (!isCopy.has(element.id)) return element;
		const { link, matte, pieceOf: _pieceOf, ...rest } = element;
		return {
			...rest,
			...(link && { link: { ...link, to: copies.get(link.to) ?? link.to } }),
			...(matte && { matte: { ...matte, by: copies.get(matte.by) ?? matte.by } }),
		} as TimelineElement;
	};
	const fixTrack = <T extends { elements: unknown[] }>(track: T): T =>
		(track.elements as TimelineElement[]).some((element) => isCopy.has(element.id))
			? { ...track, elements: (track.elements as TimelineElement[]).map(fix) }
			: track;
	return { ...tracks, overlay: tracks.overlay.map(fixTrack), main: fixTrack(tracks.main), audio: tracks.audio.map(fixTrack) };
}
