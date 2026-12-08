// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import {
	detectVoiceIntervals,
	duckMultiplier,
	eqChannels,
	loudnessGain,
	measureLoudness,
	tidyIntervals,
} from "@/audio-effects/smart-audio";
import { resolveEffectiveAudioGain } from "@/timeline/audio-state";
import { TICKS_PER_SECOND } from "@/wasm";

const RATE = 48000;

function sine(freq: number, seconds: number, amp: number): Float32Array {
	const out = new Float32Array(Math.round(RATE * seconds));
	for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / RATE) * amp;
	return out;
}

function rmsDb(data: Float32Array, from = 0.2): number {
	let s = 0;
	const start = Math.floor(data.length * from);
	for (let i = start; i < data.length; i++) s += data[i] * data[i];
	return 10 * Math.log10(s / (data.length - start));
}

describe("equaliser", () => {
	test("bass boost raises lows and leaves highs", () => {
		const low = sine(60, 1, 0.3);
		const high = sine(5000, 1, 0.3);
		const before = [rmsDb(low), rmsDb(high)];
		eqChannels([low, high], RATE, { low: 6, mid: 0, high: 0 });
		expect(rmsDb(low) - before[0]).toBeGreaterThan(4.5);
		expect(Math.abs(rmsDb(high) - before[1])).toBeLessThan(0.5);
	});
	test("mid cut lowers 1 kHz", () => {
		const mid = sine(1000, 1, 0.3);
		const before = rmsDb(mid);
		eqChannels([mid], RATE, { low: 0, mid: -9, high: 0 });
		expect(before - rmsDb(mid)).toBeGreaterThan(8);
	});
});

describe("loudness", () => {
	test("a 1 kHz sine at -20 dBFS in both channels reads about -20 LUFS", () => {
		// Stereo 0 dBFS 1 kHz sine reads about +0.4 LUFS... per channel -3.01 dB RMS.
		const amp = 10 ** (-20 / 20);
		const l = sine(1000, 3, amp);
		const r = sine(1000, 3, amp);
		const lufs = measureLoudness([l, r], RATE);
		expect(lufs).toBeGreaterThan(-21);
		expect(lufs).toBeLessThan(-19);
	});
	test("6 dB quieter reads 6 LU lower; gain targets -14", () => {
		const a = measureLoudness([sine(1000, 2, 0.2)], RATE);
		const b = measureLoudness([sine(1000, 2, 0.1)], RATE);
		expect(a - b).toBeCloseTo(6.02, 1);
		expect(loudnessGain(-20)).toBe(6);
		expect(loudnessGain(Number.NEGATIVE_INFINITY)).toBe(0);
		expect(loudnessGain(-60)).toBe(20);
	});
});

describe("voices and ducking", () => {
	test("finds a burst of sound in quiet noise", () => {
		const data = new Float32Array(RATE * 4);
		let seed = 1;
		for (let i = 0; i < data.length; i++) {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			data[i] = ((seed / 4294967296) * 2 - 1) * 0.002;
		}
		for (let i = RATE * 1; i < RATE * 2.5; i++) data[i] += Math.sin((2 * Math.PI * 300 * i) / RATE) * 0.3;
		const found = detectVoiceIntervals(data, RATE);
		expect(found.length).toBe(1);
		expect(found[0][0]).toBeCloseTo(1, 1);
		expect(found[0][1]).toBeCloseTo(2.5, 1);
	});
	test("tidy joins short gaps and drops blips", () => {
		expect(tidyIntervals([[0, 1], [1.2, 2], [5, 5.05]])).toEqual([[0, 2]]);
	});
	test("duck envelope: full inside, ramps outside, none far away", () => {
		const duck = { amount: 12, intervals: [[2, 4]] as Array<[number, number]> };
		const floor = 10 ** (-12 / 20);
		expect(duckMultiplier(duck, 3)).toBeCloseTo(floor, 5);
		expect(duckMultiplier(duck, 0)).toBe(1);
		expect(duckMultiplier(duck, 10)).toBe(1);
		const ramp = duckMultiplier(duck, 4.25);
		expect(ramp).toBeGreaterThan(floor);
		expect(ramp).toBeLessThan(1);
	});
	test("clip gain includes loudness and ducking", () => {
		const element = {
			type: "audio",
			startTime: 10 * TICKS_PER_SECOND,
			duration: 10 * TICKS_PER_SECOND,
			params: { volume: 0 },
			loudness: { gainDb: 6, measured: -20 },
			duck: { amount: 12, intervals: [[12, 14]] },
		} as never;
		expect(resolveEffectiveAudioGain({ element, localTime: 0 })).toBeCloseTo(10 ** (6 / 20), 4);
		expect(resolveEffectiveAudioGain({ element, localTime: 3 })).toBeCloseTo(10 ** (-6 / 20), 4);
	});
});
