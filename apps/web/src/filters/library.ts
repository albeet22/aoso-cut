// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** The filters as the panel offers them: one card per look, by subject. */
import { FILTER_PRESETS, type FilterPreset, getFilterPreset } from "./definitions";

export type FilterGroup = "bright" | "people" | "places" | "food" | "film" | "cinema" | "soft" | "mono";

export const FILTER_GROUPS: Array<{ key: FilterGroup; title: string }> = [
	{ key: "bright", title: "Bright and bold" },
	{ key: "people", title: "People" },
	{ key: "places", title: "Travel and nature" },
	{ key: "food", title: "Food" },
	{ key: "film", title: "Film and vintage" },
	{ key: "cinema", title: "Cinema" },
	{ key: "soft", title: "Soft and pastel" },
	{ key: "mono", title: "Black and white" },
];

/** Looks and families by the start of their ids ("portrait-3", "x-autumn-6"). */
const MEMBERS: Record<FilterGroup, string> = {
	bright: "vivid pop punch bright warm cool cyber invert-hue neon x-chrome x-summer",
	people: "portrait x-selfie x-skin soft-glow dreamy",
	places: "landscape golden sunset desert lush arctic season x-travel x-city x-beach x-tropical x-sky x-green x-ocean x-dawn x-dusk x-golden x-spring x-autumn x-winter x-snow x-urban",
	food: "food x-food x-coffee",
	film: "vintage film warm-film sepia fade x-instant x-seventies x-eighties x-nineties x-faded x-cross x-lomo x-bleach",
	cinema: "cinematic teal cinema dramatic moody night steel matte x-drama x-matte",
	soft: "pastel rose x-rosegold x-lavender x-mint",
	mono: "bw noir mono x-silver x-ink",
};

const groupOf = new Map(
	(Object.keys(MEMBERS) as FilterGroup[]).flatMap((group) => MEMBERS[group].split(" ").map((stem) => [stem, group] as const)),
);

/** The same picture as another filter, under another name. */
const REPEATS = new Set(["mono-1" /* bw */, "landscape-1" /* vivid */]);

/** Fully grey or nearly: at two thirds of its strength it would no longer be. */
const GREY_LOOKS = new Set(["x-silver", "x-ink"]);

const stemOf = (id: string) => id.replace(/-\d$/, "");

export interface FilterChoice {
	id: string;
	name: string;
	group: FilterGroup;
	/** The strength it starts at, 0..100. */
	strength: number;
}

/**
 * A look has six ids, from subtle to strong, which is what the strength
 * slider is for: only the strongest is offered, starting where the third was.
 */
function offer(preset: FilterPreset): FilterChoice | null {
	if (REPEATS.has(preset.id)) return null;
	const stem = stemOf(preset.id);
	const group = groupOf.get(preset.id) ?? groupOf.get(stem);
	if (!group) return null;
	if (!preset.id.startsWith("x-")) return { id: preset.id, name: preset.name, group, strength: 100 };
	const [step, strength] = GREY_LOOKS.has(stem) ? ["3", 100] : ["6", 67];
	return preset.id.endsWith(`-${step}`) ? { id: preset.id, name: preset.name.replace(/ \d$/, ""), group, strength } : null;
}

/** Counts again where a repeat was left out: no family starts at "2". */
function renumber(choices: FilterChoice[]): FilterChoice[] {
	const count = new Map<string, number>();
	return choices.map((choice) => {
		const [, family] = /^(.+) \d+$/.exec(choice.name) ?? [];
		if (!family) return choice;
		const number = (count.get(family) ?? 0) + 1;
		count.set(family, number);
		return { ...choice, name: `${family} ${number}` };
	});
}

export const FILTER_LIBRARY: FilterChoice[] = renumber(FILTER_PRESETS.flatMap((preset) => offer(preset) ?? []));

/** The card for a filter in use, whichever of a look's six steps it is. */
export function cardOfFilter(id: string | null): string | null {
	if (!id || !getFilterPreset(id)) return null;
	if (id === "mono-1") return "bw";
	if (id === "landscape-1") return "vivid";
	if (!id.startsWith("x-")) return id;
	return FILTER_LIBRARY.find((choice) => stemOf(choice.id) === stemOf(id))?.id ?? null;
}
