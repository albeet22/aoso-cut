// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { paragraphDirections } from "../letters";
import { wrapLines } from "../wrap";

const measure = (line: string) => line.length * 10;

test("lines break at spaces once they are too wide, and keep count of their letters", () => {
	const text = "one two three four";
	const { lines, starts } = wrapLines({ content: text, maxWidth: 90, measure });
	expect(lines).toEqual(["one two", "three", "four"]);
	// Animated captions count letters through the whole text, spaces included.
	expect(starts.map((start, i) => text.slice(start, start + lines[i].length))).toEqual(lines);
});

test("the writer's own breaks stay, and count for nothing in the letters", () => {
	const { lines, starts } = wrapLines({ content: "ab\ncd ef", maxWidth: 40, measure });
	expect(lines).toEqual(["ab", "cd", "ef"]);
	expect(starts).toEqual([0, 2, 5]);
});

test("each line reads the way its own words do", () => {
	expect(paragraphDirections("مرحباً!\nHello!\n2026\n٥٠٪")).toEqual([true, false, true, true]);
	expect(paragraphDirections("AOSO CUT رائع!")).toEqual([false]);
	expect(paragraphDirections("«AOSO» تطبيق")).toEqual([false]);
	expect(paragraphDirections("123")).toEqual([false]);
	// A line broken by the frame belongs to the line it came from.
	expect(wrapLines({ content: "ab\ncd ef", maxWidth: 40, measure }).paragraphs).toEqual([0, 1, 1]);
});

test("a word wider than the frame stays whole; without a width nothing breaks", () => {
	expect(wrapLines({ content: "extraordinary day", maxWidth: 60, measure }).lines).toEqual(["extraordinary", "day"]);
	expect(wrapLines({ content: "one two three", measure }).lines).toEqual(["one two three"]);
	expect(wrapLines({ content: "", maxWidth: 60, measure }).lines).toEqual([""]);
});
