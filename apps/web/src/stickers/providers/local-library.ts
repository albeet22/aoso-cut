// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { buildStickerId, parseStickerId } from "../sticker-id";
import type {
	StickerBrowseResult,
	StickerItem,
	StickerProvider,
	StickerSearchResult,
} from "../types";

/**
 * A sticker library shipped with the app as static SVG files.
 *
 * Files live under `public/<baseUrl>/`: one `<id>.svg` per sticker plus an
 * `index.json` listing them, so everything works offline.
 */
interface LibraryEntry {
	id: string;
	name: string;
	tags: string[];
	group: string;
}

interface LocalLibraryConfig {
	id: string;
	baseUrl: string;
	/** Group key -> section title, in display order. */
	groups: Array<{ key: string; title: string }>;
}

const DEFAULT_SEARCH_LIMIT = 100;

function normalize(text: string): string {
	return text.trim().toLowerCase();
}

export function createLocalLibraryProvider({
	id,
	baseUrl,
	groups,
}: LocalLibraryConfig): StickerProvider {
	let entriesPromise: Promise<LibraryEntry[]> | null = null;

	const loadEntries = (): Promise<LibraryEntry[]> => {
		if (!entriesPromise) {
			entriesPromise = fetch(`${baseUrl}/index.json`)
				.then((response) => {
					if (!response.ok) {
						throw new Error(`HTTP ${response.status}`);
					}
					return response.json() as Promise<LibraryEntry[]>;
				})
				.catch((error) => {
					console.error(`Failed to load sticker library "${id}":`, error);
					entriesPromise = null;
					return [];
				});
		}
		return entriesPromise;
	};

	const fileUrl = (value: string) =>
		`${baseUrl}/${encodeURIComponent(value)}.svg`;

	const toItem = (entry: LibraryEntry): StickerItem => ({
		id: buildStickerId({ providerId: id, providerValue: entry.id }),
		provider: id,
		name: entry.name,
		previewUrl: fileUrl(entry.id),
		metadata: { group: entry.group, tags: entry.tags },
	});

	return {
		id,

		async search({ query, options }): Promise<StickerSearchResult> {
			const entries = await loadEntries();
			const limit = Math.max(1, options?.limit ?? DEFAULT_SEARCH_LIMIT);
			const q = normalize(query);
			if (!q) {
				return {
					items: entries.slice(0, limit).map(toItem),
					total: entries.length,
					hasMore: entries.length > limit,
				};
			}

			const scored: Array<{ entry: LibraryEntry; score: number }> = [];
			for (const entry of entries) {
				const name = normalize(entry.name);
				let score = 0;
				if (name === q) score = 4;
				else if (name.startsWith(q)) score = 3;
				else if (entry.tags.some((tag) => normalize(tag) === q)) score = 2;
				else if (
					name.includes(q) ||
					entry.tags.some((tag) => normalize(tag).includes(q))
				)
					score = 1;
				if (score > 0) scored.push({ entry, score });
			}
			scored.sort((a, b) => b.score - a.score);

			return {
				items: scored.slice(0, limit).map(({ entry }) => toItem(entry)),
				total: scored.length,
				hasMore: scored.length > limit,
			};
		},

		async browse({ options }): Promise<StickerBrowseResult> {
			const entries = await loadEntries();
			const limit = options?.limit;
			const sections = groups
				.map(({ key, title }) => {
					const inGroup = entries.filter((entry) => entry.group === key);
					const items = (limit ? inGroup.slice(0, limit) : inGroup).map(toItem);
					return {
						id: `${id}-${key}`,
						title,
						items,
						hasMore: limit ? inGroup.length > limit : false,
						layout: "grid" as const,
					};
				})
				.filter((section) => section.items.length > 0);

			// The "All" tab shows a single preview row per library, so mix
			// stickers from every group into that first section.
			if (limit && sections.length > 1) {
				const mixed: StickerItem[] = [];
				for (let i = 0; mixed.length < limit; i++) {
					let added = false;
					for (const section of sections) {
						if (section.items[i] && mixed.length < limit) {
							mixed.push(section.items[i]);
							added = true;
						}
					}
					if (!added) break;
				}
				return {
					sections: [{ ...sections[0], id: `${id}-preview`, items: mixed }],
				};
			}

			return { sections };
		},

		resolveUrl({ stickerId }): string {
			const { providerValue } = parseStickerId({ stickerId });
			return fileUrl(providerValue);
		},
	};
}

export const packProvider = createLocalLibraryProvider({
	id: "pack",
	baseUrl: "/stickers/pack",
	groups: [
		{ key: "badges", title: "Badges" },
		{ key: "arabic", title: "عربي" },
		{ key: "words", title: "Words" },
		{ key: "sale", title: "Sale & offers" },
		{ key: "callouts", title: "Bubbles & arrows" },
		{ key: "faces", title: "Faces" },
		{ key: "occasions", title: "Occasions" },
		{ key: "ratings", title: "Likes & ratings" },
		{ key: "weather", title: "Weather" },
		{ key: "social", title: "Icons" },
		{ key: "numbers", title: "Numbers" },
		{ key: "frames", title: "Frames" },
		{ key: "decor", title: "Decorations" },
	],
});

export const emojiProvider = createLocalLibraryProvider({
	id: "emoji",
	baseUrl: "/stickers/emoji",
	groups: [
		{ key: "smileys", title: "Smileys & emotion" },
		{ key: "people", title: "People & body" },
		{ key: "animals", title: "Animals & nature" },
		{ key: "food", title: "Food & drink" },
		{ key: "travel", title: "Travel & places" },
		{ key: "activities", title: "Activities" },
		{ key: "objects", title: "Objects" },
		{ key: "symbols", title: "Symbols" },
	],
});
