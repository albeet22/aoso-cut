// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { getTemplate } from "@/templates/definitions";
import { splitAlpha, withAlpha } from "@/text/components/text-transparency-section";
import { searchEverything } from "./catalog";
import { matchesWords, normalizeSearch, queryWords, searchText } from "./match";

describe("search matching", () => {
	test("Arabic spellings and diacritics don't matter", () => {
		expect(normalizeSearch("إطارٌ مُفرَّغ")).toBe(normalizeSearch("اطار مفرغ"));
		expect(normalizeSearch("زجاجـــي")).toBe("زجاجي");
		expect(normalizeSearch("مدرسة")).toBe(normalizeSearch("مدرسه"));
		expect(normalizeSearch("Café ZOOM")).toBe("cafe zoom");
	});

	test("every word must be found", () => {
		const hay = searchText("Frosted glass", ["blur"]);
		expect(matchesWords(queryWords("glass"), hay)).toBe(true);
		expect(matchesWords(queryWords("glass blur"), hay)).toBe(true);
		expect(matchesWords(queryWords("glass neon"), hay)).toBe(false);
	});

	test("Arabic words find English-named items through their translations", () => {
		const groups = searchEverything("زجاج");
		const templates = groups.find((g) => g.category === "templates")?.items.map((i) => i.id) ?? [];
		expect(templates).toContain("frosted-glass");
		const shafaf = searchEverything("شفاف").find((g) => g.category === "templates")?.items.map((i) => i.id) ?? [];
		expect(shafaf).toContain("see-through-text");
	});

	test("results come grouped, best first", () => {
		const groups = searchEverything("zoom");
		const categories = groups.map((g) => g.category);
		expect(categories).toContain("transitions");
		expect(categories).toContain("animation");
		const transitions = groups.find((g) => g.category === "transitions")?.items ?? [];
		expect(normalizeSearch(transitions[0].name).startsWith("zoom")).toBe(true);
		expect(searchEverything("   ")).toEqual([]);
		expect(searchEverything("qqzzxxnothing")).toEqual([]);
	});
});

describe("see-through templates", () => {
	const wide = { canvas: { width: 1920, height: 1080 }, arabic: false };
	const tall = { canvas: { width: 1080, height: 1920 }, arabic: false };

	test("video through letters: a text-masked first clip, then the full clips, in the frame asked for", () => {
		const t = getTemplate("see-through-text");
		const plan = t!.build(3, tall);
		expect(plan.canvas).toEqual({ width: 1080, height: 1920 });
		expect(plan.clips[0].textMask?.content).toBe("DREAM");
		expect(plan.clips.slice(1).every((c) => !c.textMask)).toBe(true);
		expect(plan.clips).toHaveLength(4);
		expect(plan.background).toBeTruthy();
		// Letters are smaller on a tall screen.
		expect(plan.clips[0].textMask!.size).toBeLessThan(t!.build(1, wide).clips[0].textMask!.size);
		expect(t!.build(1, { ...wide, arabic: true }).clips[0].textMask?.content).toBe("حلم");
	});

	test("frosted glass: one panel across the whole video, with the title in it", () => {
		const plan = getTemplate("frosted-glass")!.build(4, wide);
		const total = plan.clips.reduce((n, c) => n + c.seconds, 0);
		expect(plan.glass).toHaveLength(1);
		expect(plan.glass![0].seconds).toBeCloseTo(total, 5);
		expect(plan.texts[0].y).toBeCloseTo(plan.glass![0].y, 5);
		expect(plan.glass![0].tint).toMatch(/^#[0-9a-f]{8}$/);
	});
});

describe("text transparency", () => {
	test("colours with and without alpha", () => {
		expect(splitAlpha("#ffffff")).toEqual({ rgb: "#ffffff", alpha: 1 });
		expect(splitAlpha("#ff000080").alpha).toBeCloseTo(0.5, 2);
		expect(withAlpha("#ff0000", 0.5)).toBe("#ff000080");
		expect(withAlpha("#ff000080", 1)).toBe("#ff0000");
		expect(withAlpha("#ff0000", 0)).toBe("#ff000000");
		expect(withAlpha("red", 0.5)).toBe("red");
	});
});
