// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { isRtlText, revealFrame, wordEnds } from "@/text/reveal";
import { buildSrt } from "@/subtitles/export-srt";
import { parseSrt } from "@/subtitles/srt";

describe("caption animations", () => {
	test("typewriter shows nothing at the start and everything by 70%", () => {
		const content = "Hello\nworld";
		const at = (t: number) =>
			revealFrame({ reveal: { type: "typewriter" }, content, localTime: t, duration: 10 })?.chars;
		expect(at(0)).toBe(0);
		expect(at(3.5)).toBe(5);
		expect(at(7)).toBe(10);
		expect(at(9.9)).toBe(10);
	});

	test("word by word always lands on whole words", () => {
		const content = "one two three";
		const ends = wordEnds(content);
		expect(ends).toEqual([3, 7, 13]);
		for (const t of [0, 1, 2.5, 4, 6, 9]) {
			const frame = revealFrame({ reveal: { type: "words" }, content, localTime: t, duration: 9 });
			expect(ends).toContain(frame?.chars ?? -1);
		}
	});

	test("karaoke highlights instead of hiding, with a colour", () => {
		const frame = revealFrame({
			reveal: { type: "karaoke", color: "#ff0000" },
			content: "a b c d",
			localTime: 5,
			duration: 10,
		});
		expect(frame?.mode).toBe("highlight");
		expect(frame?.color).toBe("#ff0000");
		expect(frame?.chars).toBeGreaterThan(0);
	});

	test("Arabic is detected as right to left", () => {
		expect(isRtlText("مرحبا بالعالم")).toBe(true);
		expect(isRtlText("Hello")).toBe(false);
	});

	test("SRT export round-trips through the importer", () => {
		const srt = buildSrt([
			{ start: 61.5, end: 63.25, text: "مرحبا" },
			{ start: 0, end: 2, text: "First line\nsecond" },
		]);
		expect(srt.startsWith("1\n00:00:00,000 --> 00:00:02,000\nFirst line\nsecond")).toBe(true);
		const parsed = parseSrt({ input: srt });
		expect(parsed.captions.map((c) => c.text)).toEqual(["First line\nsecond", "مرحبا"]);
		expect(parsed.captions[1].startTime).toBeCloseTo(61.5, 3);
		expect(parsed.captions[1].duration).toBeCloseTo(1.75, 3);
	});
});
