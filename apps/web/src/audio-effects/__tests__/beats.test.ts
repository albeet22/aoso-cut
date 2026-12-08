// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { analyzeBeats } from "@/audio-effects/beats";

/** Drum-like clicks at `bpm`, starting at `offset`, over a quiet hum. */
function clickTrack({ bpm, seconds, rate = 44100, offset = 0.25 }: { bpm: number; seconds: number; rate?: number; offset?: number }) {
	const data = new Float32Array(rate * seconds);
	for (let i = 0; i < data.length; i++) data[i] = Math.sin((2 * Math.PI * 110 * i) / rate) * 0.05;
	const interval = 60 / bpm;
	const clicks: number[] = [];
	for (let t = offset; t < seconds; t += interval) {
		clicks.push(t);
		const start = Math.round(t * rate);
		for (let k = 0; k < rate * 0.05 && start + k < data.length; k++) {
			const decay = Math.exp(-k / (rate * 0.01));
			data[start + k] += Math.sin((2 * Math.PI * 60 * k) / rate) * decay * 0.8 + (Math.random() * 2 - 1) * decay * 0.3;
		}
	}
	return { data, rate, clicks };
}

describe("beat detection", () => {
	for (const bpm of [90, 120, 128, 150]) {
		test(`finds ${bpm} BPM and lands on the beats`, () => {
			const { data, rate, clicks } = clickTrack({ bpm, seconds: 20 });
			const result = analyzeBeats(data, rate);
			expect(Math.abs(result.bpm - bpm)).toBeLessThan(bpm * 0.04);
			const errors = result.beats
				.filter((b) => b > 1 && b < 19)
				.map((b) => Math.min(...clicks.map((c) => Math.abs(c - b))));
			const meanError = errors.reduce((a, b) => a + b, 0) / errors.length;
			expect(meanError).toBeLessThan(0.035);
			expect(result.beats.length).toBeGreaterThan((20 * bpm) / 60 - 4);
		});
	}

	test("a steady tone or hum has no beats", () => {
		const rate = 44100;
		const tone = new Float32Array(rate * 6);
		for (let i = 0; i < tone.length; i++) tone[i] = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.5;
		expect(analyzeBeats(tone, rate).beats).toEqual([]);
		const hum = new Float32Array(rate * 6);
		for (let i = 0; i < hum.length; i++) hum[i] = (Math.random() * 2 - 1) * 0.1;
		expect(analyzeBeats(hum, rate).beats).toEqual([]);
	});
});
