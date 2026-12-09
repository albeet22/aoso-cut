// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Media library extras: bins (folders) and favourites per project, search
 * and filters, finding clips whose media is gone, and swapping a file
 * everywhere it's used.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MediaAsset } from "@/media/types";
import type { SceneTracks, TimelineElement } from "@/timeline";

export interface MediaBin {
	id: string;
	name: string;
}

interface ProjectLibrary {
	bins: MediaBin[];
	binOf: Record<string, string>;
	favourites: string[];
}

const EMPTY: ProjectLibrary = { bins: [], binOf: {}, favourites: [] };

interface LibraryState {
	byProject: Record<string, ProjectLibrary>;
	get: (projectId: string) => ProjectLibrary;
	addBin: (projectId: string, name: string) => string;
	removeBin: (projectId: string, binId: string) => void;
	moveToBin: (projectId: string, assetIds: string[], binId: string | null) => void;
	toggleFavourite: (projectId: string, assetIds: string[]) => void;
}

export const useMediaLibrary = create<LibraryState>()(
	persist(
		(set, get) => {
			const update = (projectId: string, fn: (lib: ProjectLibrary) => ProjectLibrary) =>
				set((state) => ({ byProject: { ...state.byProject, [projectId]: fn(state.byProject[projectId] ?? EMPTY) } }));
			return {
				byProject: {},
				get: (projectId) => get().byProject[projectId] ?? EMPTY,
				addBin: (projectId, name) => {
					const id = `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
					update(projectId, (lib) => ({ ...lib, bins: [...lib.bins, { id, name: name.trim() || "Bin" }] }));
					return id;
				},
				removeBin: (projectId, binId) =>
					update(projectId, (lib) => ({
						...lib,
						bins: lib.bins.filter((b) => b.id !== binId),
						binOf: Object.fromEntries(Object.entries(lib.binOf).filter(([, b]) => b !== binId)),
					})),
				moveToBin: (projectId, assetIds, binId) =>
					update(projectId, (lib) => {
						const binOf = { ...lib.binOf };
						for (const id of assetIds) {
							if (binId) binOf[id] = binId;
							else delete binOf[id];
						}
						return { ...lib, binOf };
					}),
				toggleFavourite: (projectId, assetIds) =>
					update(projectId, (lib) => {
						const all = assetIds.every((id) => lib.favourites.includes(id));
						return {
							...lib,
							favourites: all
								? lib.favourites.filter((id) => !assetIds.includes(id))
								: [...new Set([...lib.favourites, ...assetIds])],
						};
					}),
			};
		},
		{ name: "aoso-media-library", partialize: (state) => ({ byProject: state.byProject }) },
	),
);

export type MediaFilter = "all" | "video" | "audio" | "image" | "favourites" | "unused";

function timelineElements(tracks: SceneTracks): TimelineElement[] {
	const lists: Array<{ elements: unknown[] }> = [tracks.main, ...tracks.overlay, ...(tracks.audio ?? [])];
	return lists.flatMap((t) => t.elements as TimelineElement[]);
}

/** Media ids used by any clip in these scenes. */
export function usedMediaIds(scenes: Array<{ tracks: SceneTracks }>): Set<string> {
	const ids = new Set<string>();
	for (const scene of scenes) {
		for (const element of timelineElements(scene.tracks)) {
			const mediaId = (element as { mediaId?: string }).mediaId;
			if (mediaId) ids.add(mediaId);
		}
	}
	return ids;
}

export function filterMedia(
	assets: MediaAsset[],
	{
		query,
		filter,
		bin,
		library,
		used,
	}: { query: string; filter: MediaFilter; bin: string | null; library: ProjectLibrary; used: Set<string> },
): MediaAsset[] {
	const q = query.trim().toLowerCase();
	return assets.filter((asset) => {
		if (q && !asset.name.toLowerCase().includes(q)) return false;
		if (bin && library.binOf[asset.id] !== bin) return false;
		switch (filter) {
			case "video":
			case "audio":
			case "image":
				return asset.type === filter;
			case "favourites":
				return library.favourites.includes(asset.id);
			case "unused":
				return !used.has(asset.id);
			default:
				return true;
		}
	});
}

export interface MissingMedia {
	mediaId: string;
	/** A clip name, usually the original file name. */
	name: string;
	type: string;
	clips: number;
}

/** Clips pointing at media that isn't in the project any more. */
export function findMissingMedia(scenes: Array<{ tracks: SceneTracks }>, assets: MediaAsset[]): MissingMedia[] {
	const known = new Set(assets.map((a) => a.id));
	const missing = new Map<string, MissingMedia>();
	for (const scene of scenes) {
		for (const element of timelineElements(scene.tracks)) {
			const mediaId = (element as { mediaId?: string }).mediaId;
			if (!mediaId || known.has(mediaId)) continue;
			const entry = missing.get(mediaId) ?? { mediaId, name: element.name, type: element.type, clips: 0 };
			entry.clips++;
			missing.set(mediaId, entry);
		}
	}
	return [...missing.values()];
}

/** The same tracks with every clip of `fromId` now using `toId`. */
export function swapMedia(tracks: SceneTracks, fromId: string, toId: string): SceneTracks {
	const swapTrack = <T extends { elements: unknown[] }>(track: T): T => ({
		...track,
		elements: (track.elements as TimelineElement[]).map((element) =>
			(element as { mediaId?: string }).mediaId === fromId ? ({ ...element, mediaId: toId } as TimelineElement) : element,
		),
	});
	return {
		...tracks,
		main: swapTrack(tracks.main),
		overlay: tracks.overlay.map(swapTrack),
		audio: (tracks.audio ?? []).map(swapTrack),
	};
}
