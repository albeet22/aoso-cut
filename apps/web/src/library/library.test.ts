// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { FILTER_PRESETS, getFilterPreset } from "@/filters/definitions";
import { cardOfFilter, FILTER_GROUPS, FILTER_LIBRARY } from "@/filters/library";
import { FX_GROUPS, FX_LIBRARY, getFxDefinition } from "@/fx/definitions";
import { translateString } from "@/i18n/translate-dom";
import { SFX_CATEGORIES, SFX_LIBRARY } from "@/sfx/library";
import { TEXT_PRESET_GROUPS, TEXT_PRESETS } from "@/text/presets";
import { TITLES } from "@/titles/definitions";
import { getTransitionDefinition, TRANSITION_GROUPS, TRANSITIONS } from "@/transitions/definitions";
import { effectFamily, filterFamily, groupFamilies, soundFamily, textFamily, titleFamily, toSections, transitionFamily } from "./families";

const repeated = (names: string[]) => names.filter((name, i) => names.indexOf(name) !== i);

describe("libraries without repeats", () => {
	test("retired twins are not offered, but saved projects still find them", () => {
		const offered = new Set(TRANSITIONS.map((t) => t.id));
		for (const id of ["push-smooth-left", "hard-wipe-up", "barn-door", "split-vertical", "pinwheel", "x-jitter-2"]) {
			expect(offered.has(id)).toBe(false);
			expect(getTransitionDefinition(id)?.id).toBe(id);
		}
		const effects = new Set(FX_LIBRARY.map((f) => f.id));
		for (const id of ["mirror", "mirror-vertical", "split-2", "chroma-key", "privacy-blur"]) {
			expect(effects.has(id)).toBe(false);
			expect(getFxDefinition(id)?.id).toBe(id);
		}
		for (const id of ["x-autumn-1", "x-ink-6", "mono-1", "landscape-1"]) expect(getFilterPreset(id)?.id).toBe(id);
	});

	test("every filter belongs to a card, and no look shows twice", () => {
		const cards = new Set(FILTER_LIBRARY.map((choice) => choice.id));
		for (const preset of FILTER_PRESETS) expect(cards.has(cardOfFilter(preset.id) ?? "")).toBe(true);
		expect(cardOfFilter("x-autumn-2")).toBe("x-autumn-6");
		expect(cardOfFilter("x-ink-5")).toBe("x-ink-3");
		expect(cardOfFilter(null)).toBeNull();
		expect(repeated(FILTER_LIBRARY.map((choice) => choice.name))).toEqual([]);
	});

	test("cards carry different names, in English and in Arabic", () => {
		const cardNames = <T extends { name: string }>(items: readonly T[], familyOf: (item: T) => string | null) =>
			groupFamilies(items, familyOf).map((entry) => (entry.items.length > 1 ? entry.name : entry.items[0].name));
		const libraries: Record<string, string[]> = {
			transitions: cardNames(TRANSITIONS, transitionFamily),
			effects: cardNames(FX_LIBRARY, effectFamily),
			filters: cardNames(FILTER_LIBRARY, filterFamily),
			titles: cardNames(TITLES, titleFamily),
			"transition variants": TRANSITIONS.map((t) => t.name),
			"effect variants": FX_LIBRARY.map((f) => f.name),
		};
		for (const { key } of SFX_CATEGORIES) {
			const sounds = SFX_LIBRARY.filter((s) => s.category === key);
			libraries[`sounds/${key}`] = cardNames(sounds, soundFamily);
			libraries[`sound variants/${key}`] = sounds.map((s) => s.name);
		}
		const arabic = (name: string) => translateString(name) ?? name;
		for (const [library, names] of Object.entries(libraries)) {
			expect([library, repeated(names)]).toEqual([library, []]);
			expect([library, repeated(names.map(arabic))]).toEqual([library, []]);
		}
	});

	test("every family and heading has an Arabic name", () => {
		const names = new Set<string>();
		const collect = <T>(items: readonly T[], familyOf: (item: T) => string | null) => {
			for (const entry of groupFamilies(items, familyOf)) if (entry.items.length > 1) names.add(entry.name);
		};
		collect(TRANSITIONS, transitionFamily);
		collect(FX_LIBRARY, effectFamily);
		collect(FILTER_LIBRARY, filterFamily);
		collect(TITLES, titleFamily);
		collect(SFX_LIBRARY, soundFamily);
		for (const { key } of TEXT_PRESET_GROUPS) collect(TEXT_PRESETS.filter((p) => p.group === key), textFamily);
		for (const { title } of [...FILTER_GROUPS, ...FX_GROUPS, ...SFX_CATEGORIES, ...TEXT_PRESET_GROUPS, ...TRANSITION_GROUPS]) names.add(title);
		const missing = [...names].filter((name) => /[a-z]/i.test(name) && !/[\u0600-\u06ff]/.test(translateString(name) ?? ""));
		expect(missing).toEqual([]);
	});
});

describe("families", () => {
	test("a family sits at its first member; one of a kind stands alone", () => {
		const items = [{ id: "a1" }, { id: "b" }, { id: "a2" }, { id: "c1" }];
		const grouped = groupFamilies(items, ({ id }) => (id.length === 2 ? id[0] : null));
		expect(grouped.map((entry) => entry.items.map((item) => item.id))).toEqual([["a1", "a2"], ["b"], ["c1"]]);
	});

	test("a family stays together, under the heading most of it has", () => {
		const items = [
			{ id: "x1", group: "one" },
			{ id: "x2", group: "two" },
			{ id: "x3", group: "two" },
			{ id: "y", group: "one" },
		];
		const sections = toSections(items, [{ key: "one", title: "One" }, { key: "two", title: "Two" }, { key: "three", title: "Three" }], ({ id }) => (id[0] === "x" ? "x" : null));
		expect(sections.map((s) => [s.key, s.items.map((i) => i.id)])).toEqual([["one", ["y"]], ["two", ["x1", "x2", "x3"]]]);
	});

	test("sounds go by what they are", () => {
		const of = (name: string) => soundFamily({ name });
		expect(of("Punch 4")).toBe("Punch");
		expect(of("Notification 12 (bell)")).toBe("Notification");
		expect(of("Fast airy whoosh, left")).toBe("Airy whoosh");
		expect(of("Pluck note C#5")).toBe("Pluck note");
		expect(of("Piano chord G seventh")).toBe("Piano chord");
		expect(of("Thunder 2")).toBe("Thunder");
		expect(of("Applause")).toBe("Applause");
	});
});
