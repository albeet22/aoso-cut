import { describe, expect, test } from "bun:test";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { removeRanges, sequenceClip, splitAtTimes } from "../ranges";
import { findCuts, frameSignature } from "../scenes";
import { findSilences } from "../silence";

const T = 120000; // ticks per second
const RATE = 8000;

function tone(seconds: number, loud: boolean): Float32Array {
	const out = new Float32Array(Math.round(seconds * RATE));
	if (loud) for (let i = 0; i < out.length; i++) out[i] = 0.4 * Math.sin((i / RATE) * 2 * Math.PI * 220);
	return out;
}

function join(...parts: Float32Array[]): Float32Array {
	const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

describe("silence", () => {
	test("finds a pause between two sentences and keeps padding", () => {
		const samples = join(tone(1, true), tone(1, false), tone(1, true));
		const ranges = findSilences(samples, RATE, { thresholdDb: -40, minSilence: 0.5, padding: 0.1 });
		expect(ranges.length).toBe(1);
		expect(ranges[0][0]).toBeCloseTo(1.1, 1);
		expect(ranges[0][1]).toBeCloseTo(1.9, 1);
	});

	test("ignores short gaps and cuts leading silence fully", () => {
		const samples = join(tone(0.8, false), tone(1, true), tone(0.2, false), tone(1, true));
		const ranges = findSilences(samples, RATE, { thresholdDb: -40, minSilence: 0.5, padding: 0.1 });
		expect(ranges.length).toBe(1);
		expect(ranges[0][0]).toBe(0);
		expect(ranges[0][1]).toBeCloseTo(0.7, 1);
	});
});

function solid(r: number, g: number, b: number): Uint8ClampedArray {
	const px = new Uint8ClampedArray(64 * 4);
	for (let i = 0; i < px.length; i += 4) px.set([r, g, b, 255], i);
	return px;
}

describe("scenes", () => {
	test("finds one hard cut", () => {
		const sigs = [...Array(6)].map(() => frameSignature(solid(200, 30, 30)));
		const after = [...Array(6)].map(() => frameSignature(solid(20, 40, 220)));
		expect(findCuts([...sigs, ...after], 0.3, 2)).toEqual([6]);
	});

	test("no cut in a steady shot", () => {
		const sigs = [...Array(10)].map((_, i) => frameSignature(solid(100 + i, 100, 100)));
		expect(findCuts(sigs, 0.3, 2)).toEqual([]);
	});
});

function tracksWith(elements: Partial<TimelineElement>[]): SceneTracks {
	const base = { name: "c", params: {}, trimStart: 0, trimEnd: 0, type: "video", mediaId: "m" };
	return {
		main: {
			id: "main",
			type: "video",
			name: "Main",
			isMain: true,
			muted: false,
			hidden: false,
			elements: elements.map((e) => ({ ...base, ...e })),
		},
		overlay: [],
		audio: [],
	} as unknown as SceneTracks;
}

describe("ranges", () => {
	test("remove pauses closes gaps and keeps source sync", () => {
		const tracks = tracksWith([
			{ id: "a", startTime: 0, duration: 10 * T },
			{ id: "b", startTime: 10 * T, duration: 2 * T },
		] as Partial<TimelineElement>[]);
		const result = removeRanges(tracks, "main", "a", [
			[2 * T, 3 * T],
			[6 * T, 8 * T],
		]);
		expect(result.cuts).toBe(2);
		expect(result.removed).toBe(3 * T);
		const els = result.tracks.main.elements as TimelineElement[];
		expect(els.map((e) => [e.startTime / T, e.duration / T, e.trimStart / T])).toEqual([
			[0, 2, 0],
			[2, 3, 3],
			[5, 2, 8],
			[7, 2, 0],
		]);
		expect(els[0].id).toBe("a");
		expect(els[3].id).toBe("b");
	});

	test("split at times", () => {
		const tracks = tracksWith([{ id: "a", startTime: 0, duration: 9 * T }] as Partial<TimelineElement>[]);
		const result = splitAtTimes(tracks, "main", "a", [6 * T, 3 * T, 20 * T]);
		expect(result.cuts).toBe(2);
		expect((result.tracks.main.elements as TimelineElement[]).map((e) => e.trimStart / T)).toEqual([0, 3, 6]);
	});

	test("sequence pushes later clips", () => {
		const tracks = tracksWith([
			{ id: "a", startTime: 0, duration: 2 * T },
			{ id: "b", startTime: 2 * T, duration: 1 * T },
		] as Partial<TimelineElement>[]);
		const result = sequenceClip(tracks, "main", "a", [null, { mediaId: "rev" } as Partial<TimelineElement>, null]);
		const els = result.tracks.main.elements as TimelineElement[];
		expect(els.map((e) => e.startTime / T)).toEqual([0, 2, 4, 6]);
		expect((els[1] as { mediaId: string }).mediaId).toBe("rev");
		expect(els[3].id).toBe("b");
	});
});

import { suggestThreshold } from "../silence";
describe("suggested threshold", () => {
	test("stays well below a quiet voice over digital silence", () => {
		const quiet = new Float32Array(RATE * 2);
		for (let i = 0; i < RATE; i++) quiet[i] = 0.12 * Math.sin((i / RATE) * 2 * Math.PI * 300);
		expect(suggestThreshold(quiet, RATE)).toBeLessThanOrEqual(-30);
	});
});
