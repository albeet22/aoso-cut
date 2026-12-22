// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND as S } from "@/wasm";
import { cutOutOfTimeline, cutsFor, isFiller, mergeHeard, missingRanges, readTimeline, toSentences, type Transcripts } from "./transcript";

const clip = (id: string, start: number, length: number, over: Record<string, unknown> = {}): TimelineElement =>
	({ id, type: "video", mediaId: "m", name: id, startTime: start * S, duration: length * S, trimStart: 0, trimEnd: 0, sourceDuration: 20 * S, params: {}, ...over }) as unknown as TimelineElement;
const scene = (main: TimelineElement[], text: TimelineElement[] = [], audio: TimelineElement[] = []): SceneTracks =>
	({
		main: { id: "main", type: "video", elements: main },
		overlay: text.length ? [{ id: "text", type: "text", elements: text }] : [],
		audio: audio.length ? [{ id: "audio", type: "audio", elements: audio }] : [],
	}) as unknown as SceneTracks;
const transcripts: Transcripts = {
	m: {
		heard: [[0, 20]],
		words: [
			{ text: "Hello", start: 1, end: 1.4 },
			{ text: "um", start: 1.6, end: 1.9 },
			{ text: "my", start: 2.1, end: 2.3 },
			{ text: "friends.", start: 2.4, end: 3 },
			{ text: "Welcome", start: 5, end: 5.5 },
			{ text: "back.", start: 5.6, end: 6 },
		],
	},
};
const seconds = (list: Array<{ startTime: number; duration: number }>) =>
	list.map((e) => [Math.round((e.startTime / S) * 100) / 100, Math.round(((e.startTime + e.duration) / S) * 100) / 100]);

describe("reading the timeline as text", () => {
	test("words, fillers and pauses, in sentences", () => {
		const tokens = readTimeline(scene([clip("a", 0, 10)]), transcripts);
		expect(tokens.map((t) => (t.kind === "pause" ? "⏸" : t.text))).toEqual(["Hello", "um", "my", "friends.", "⏸", "Welcome", "back."]);
		expect(tokens.filter((t) => t.filler).map((t) => t.text)).toEqual(["um"]);
		expect(toSentences(tokens)).toHaveLength(3);
	});

	test("follows trims, moves and speed", () => {
		// Shows 5..7 s of the file, at double speed, placed at 100 s.
		const tokens = readTimeline(scene([clip("a", 100, 1, { trimStart: 5 * S, retime: { rate: 2 } })]), transcripts);
		expect(tokens.map((t) => t.text)).toEqual(["Welcome", "back."]);
		expect(tokens[1].start / S).toBeCloseTo(100.3, 3);
	});

	test("fillers in both languages", () => {
		expect(["Um,", "uhh", "أممم", "آه"].every(isFiller)).toBe(true);
		expect(["umbrella", "يعني", "hello"].some(isFiller)).toBe(false);
	});
});

describe("cutting words out", () => {
	const tracks = scene(
		[clip("a", 0, 10)],
		[clip("title", 0, 4, { type: "text", mediaId: undefined, sourceDuration: undefined }), clip("late", 5, 1, { type: "text", mediaId: undefined, sourceDuration: undefined })],
		[clip("song", 0, 10, { type: "audio", sourceType: "library", mediaId: undefined })],
	);

	test("a filler goes with the air around it; titles and music aren't chopped", () => {
		const tokens = readTimeline(tracks, transcripts);
		const ranges = cutsFor({ tokens, marked: new Set(tokens.filter((t) => t.filler).map((t) => t.id)), tracks });
		expect(ranges.map(([a, b]) => [a / S, b / S])).toEqual([[1.48, 2.02]]);
		const next = cutOutOfTimeline({ tracks, ranges, speaking: new Set(["a"]) });
		expect(seconds(next.main.elements)).toEqual([[0, 1.48], [1.48, 9.46]]);
		expect(seconds(next.overlay[0].elements)).toEqual([[0, 3.46], [4.46, 5.46]]);
		expect(seconds(next.audio[0].elements)).toEqual([[0, 9.46]]);
		// The text now reads without the word, and every other word is still there.
		expect(readTimeline(next, transcripts).filter((t) => t.kind === "word").map((t) => t.text)).toEqual(["Hello", "my", "friends.", "Welcome", "back."]);
	});

	test("a pause leaves a short breath", () => {
		const tokens = readTimeline(tracks, transcripts);
		const ranges = cutsFor({ tokens, marked: new Set(tokens.filter((t) => t.kind === "pause").map((t) => t.id)), tracks });
		expect(ranges.map(([a, b]) => [a / S, b / S])).toEqual([[3.12, 4.88]]);
	});

	test("the last words take a short tail with them, not a long one", () => {
		const tokens = readTimeline(tracks, transcripts);
		const marked = new Set(tokens.slice(-2).map((t) => t.id));
		const [[, end]] = cutsFor({ tokens, marked, tracks });
		expect(end / S).toBeCloseTo(6.08, 3);
		const short = scene([clip("a", 0, 6.3)]);
		const [[, tight]] = cutsFor({ tokens: readTimeline(short, transcripts), marked, tracks: short });
		expect(tight / S).toBeCloseTo(6.3, 3);
	});

	test("everything said can go", () => {
		const short = scene([clip("a", 0, 3.2, { trimStart: 0.7 * S })]);
		const tokens = readTimeline(short, transcripts);
		const ranges = cutsFor({ tokens, marked: new Set(tokens.map((t) => t.id)), tracks: short });
		expect(cutOutOfTimeline({ tracks: short, ranges, speaking: new Set(["a"]) }).main.elements.length).toBeLessThanOrEqual(1);
	});
});

describe("what was listened to", () => {
	test("only the missing part is heard again", () => {
		expect(missingRanges([0, 10], [[2, 4], [9.9, 12]])).toEqual([[0, 2], [4, 9.9]]);
		const merged = mergeHeard(transcripts.m, [4, 8], [{ text: "Hi", start: 5, end: 5.2 }]);
		expect(merged.words.map((w) => w.text)).toEqual(["Hello", "um", "my", "friends.", "Hi"]);
		expect(merged.heard).toEqual([[0, 20]]);
	});
});
