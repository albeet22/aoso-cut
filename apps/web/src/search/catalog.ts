// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** What "Search everything" looks through: every built-in list, by panel. */
import type { Tab } from "@/components/editor/panels/assets/assets-panel-store";
import { FX_LIBRARY } from "@/fx/definitions";
import { FILTER_GROUPS, FILTER_LIBRARY } from "@/filters/library";
import { MOTION_PRESETS } from "@/motion/definitions";
import { SFX_LIBRARY } from "@/sfx/library";
import { PROJECT_TEMPLATES } from "@/templates/definitions";
import { TEXT_PRESETS, TEXT_PRESET_GROUPS } from "@/text/presets";
import { TITLES } from "@/titles/definitions";
import { TRANSITIONS } from "@/transitions/definitions";
import { matchScore, queryWords, searchText } from "./match";

export type SearchCategory = "templates" | "text" | "titles" | "effects" | "transitions" | "animation" | "filters" | "sounds";

export interface SearchItem {
	category: SearchCategory;
	id: string;
	name: string;
	/** Normalised text to match against (built once). */
	haystack: string;
}

/** Where each kind of result lives. */
export const CATEGORY_TAB: Record<SearchCategory, Tab> = {
	templates: "templates",
	text: "text",
	titles: "text",
	effects: "effects",
	transitions: "transitions",
	animation: "animation",
	filters: "adjustment",
	sounds: "sounds",
};

export const CATEGORY_TITLE: Record<SearchCategory, string> = {
	templates: "Templates",
	text: "Text styles",
	titles: "Titles & intros",
	effects: "Effects",
	transitions: "Transitions",
	animation: "Animation",
	filters: "Filters",
	sounds: "Sounds",
};

let index: SearchItem[] | null = null;

function item(category: SearchCategory, id: string, name: string, ...more: Array<string | readonly string[] | undefined>): SearchItem {
	return { category, id, name, haystack: searchText(name, ...more) };
}

/** Built on first use (translations included), then kept. */
export function searchIndex(): SearchItem[] {
	if (index) return index;
	const groupTitle = new Map(TEXT_PRESET_GROUPS.map((g) => [g.key as string, g.title]));
	index = [
		...PROJECT_TEMPLATES.map((t) => item("templates", t.id, t.name, t.hint, t.keywords)),
		...TEXT_PRESETS.map((p) => item("text", p.id, p.name, p.sample, groupTitle.get(p.group))),
		...TITLES.map((t) => item("titles", t.id, t.name, t.group)),
		...FX_LIBRARY.map((f) => item("effects", f.id, f.name, f.group, f.keywords)),
		...TRANSITIONS.map((t) => item("transitions", t.id, t.name, t.group, t.keywords)),
		...MOTION_PRESETS.map((m) => item("animation", m.id, m.name, m.kind, m.keywords)),
		...FILTER_LIBRARY.map((f) => item("filters", f.id, f.name, FILTER_GROUPS.find((g) => g.key === f.group)?.title)),
		...SFX_LIBRARY.map((s) => item("sounds", s.id, s.name, s.category, s.keywords)),
	];
	return index;
}

/** Matches, best first, grouped by category in a fixed order. */
export function searchEverything(query: string): Array<{ category: SearchCategory; items: SearchItem[] }> {
	const words = queryWords(query);
	if (words.length === 0) return [];
	const scored = new Map<SearchCategory, Array<{ item: SearchItem; score: number }>>();
	for (const it of searchIndex()) {
		const score = matchScore(words, it.name, it.haystack);
		if (score === 0) continue;
		const list = scored.get(it.category) ?? [];
		list.push({ item: it, score });
		scored.set(it.category, list);
	}
	const order = Object.keys(CATEGORY_TITLE) as SearchCategory[];
	return order
		.filter((c) => scored.has(c))
		.map((category) => ({
			category,
			items: (scored.get(category) ?? []).sort((a, b) => b.score - a.score).map((s) => s.item),
		}));
}

/** For a panel: does this item match the current query (true when there's no query)? */
export function makeMatcher(query: string): (name: string, ...more: Array<string | readonly string[] | undefined>) => boolean {
	const words = queryWords(query);
	if (words.length === 0) return () => true;
	const cache = new Map<string, string>();
	return (name, ...more) => {
		const key = `${name}\u0000${more.flat().join("\u0001")}`;
		let hay = cache.get(key);
		if (hay === undefined) {
			hay = searchText(name, ...more);
			cache.set(key, hay);
		}
		return words.every((w) => (hay as string).includes(w));
	};
}
