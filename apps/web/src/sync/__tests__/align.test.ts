// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { alignEnvelopes, alignedStart, soundEnvelope } from "@/sync/align";

const RATE = 16000;

/** A "scene": random claps and words over noise, the same for both mics. */
function scene(seconds: number, seed: number): Float32Array {
	let s = seed;
	const rand = () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 4294967296;
	};
	const out = new Float32Array(seconds * RATE);
	for (let i = 0; i < out.length; i++) out[i] = (rand() * 2 - 1) * 0.01;
	for (let e = 0; e < seconds * 3; e++) {
		const start = Math.floor(rand() * (out.length - RATE));
		const len = Math.floor((0.05 + rand() * 0.4) * RATE);
		const f = 150 + rand() * 800;
		for (let i = 0; i < len; i++) out[start + i] += Math.sin((2 * Math.PI * f * i) / RATE) * Math.exp(-i / (len / 3)) * 0.5;
	}
	return out;
}

test("finds the offset between two recordings of the same moment", () => {
	const world = scene(40, 7);
	// Camera A starts recording 3.25 s into the scene, mic B at 10 s, and B is quieter and noisier.
	const a = world.slice(Math.round(3.25 * RATE), Math.round(33 * RATE));
	const b = world.slice(10 * RATE, 38 * RATE).map((v, i) => v * 0.4 + Math.sin(i * 0.37) * 0.002);
	const result = alignEnvelopes(soundEnvelope(a, RATE), soundEnvelope(b, RATE));
	// Something at time t in A is at t - offset in B: offset = 10 - 3.25.
	expect(result.offset).toBeCloseTo(6.75, 2);
	expect(result.confidence).toBeGreaterThan(0.25);
});

test("unrelated sounds give a low confidence", () => {
	const a = scene(20, 1);
	const b = scene(20, 99);
	expect(alignEnvelopes(soundEnvelope(a, RATE), soundEnvelope(b, RATE)).confidence).toBeLessThan(0.15);
});

test("timeline placement", () => {
	// A starts at 2 s on the timeline with nothing trimmed; B must start 6.75 s earlier in its own time.
	expect(alignedStart({ aStart: 2, aTrim: 0, bTrim: 0, offset: -6.75 })).toBeCloseTo(-4.75);
	expect(alignedStart({ aStart: 2, aTrim: 1, bTrim: 0.5, offset: 3 })).toBeCloseTo(4.5);
});
