// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { generateMusic, MUSIC_MOODS, MUSIC_RATE } from "@/music/generator";
import { analyzeBeats } from "@/audio-effects/beats";

test("every mood renders the asked length, clean and loud enough", () => {
	for (const mood of MUSIC_MOODS) {
		const t0 = performance.now();
		const [l, r] = generateMusic({ mood: mood.id, seconds: 12, seed: 3 });
		const ms = performance.now() - t0;
		expect(l.length).toBe(12 * MUSIC_RATE);
		expect(r.length).toBe(l.length);
		let peak = 0;
		let energy = 0;
		for (let i = 0; i < l.length; i++) {
			expect(Number.isFinite(l[i])).toBe(true);
			peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
			energy += l[i] * l[i];
		}
		expect(peak).toBeLessThanOrEqual(0.85);
		expect(peak).toBeGreaterThan(0.8);
		expect(Math.sqrt(energy / l.length)).toBeGreaterThan(0.05);
		// Fades in and out.
		expect(Math.abs(l[0])).toBeLessThan(1e-3);
		expect(Math.abs(l[l.length - 1])).toBeLessThan(1e-3);
		// Fast enough to make a few minutes of music in seconds.
		expect(ms).toBeLessThan(4000);
	}
}, 120_000);

test("same seed, same music; new seed, different music", () => {
	const a = generateMusic({ mood: "upbeat", seconds: 5, seed: 1 })[0];
	const b = generateMusic({ mood: "upbeat", seconds: 5, seed: 1 })[0];
	const c = generateMusic({ mood: "upbeat", seconds: 5, seed: 2 })[0];
	expect(a).toEqual(b);
	let diff = 0;
	for (let i = 0; i < a.length; i += 101) diff += Math.abs(a[i] - c[i]);
	expect(diff).toBeGreaterThan(1);
});

test("the beat detector hears the intended tempo", () => {
	const [l] = generateMusic({ mood: "upbeat", seconds: 16, seed: 5 });
	const result = analyzeBeats(l, MUSIC_RATE);
	expect(Math.abs(result.bpm - 118)).toBeLessThan(3);
});
