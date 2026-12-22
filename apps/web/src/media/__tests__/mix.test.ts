// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { projectSizeForMedia } from "@/canvas/sizes";
import { chunkPosition, copyChunk } from "@/media/decode-range";
import { clusterRanges, mixChannel } from "@/media/mix";
import { exportSizeFor } from "@/services/renderer/scene-exporter";

const RATE = 1000;
const ramp = (n: number) => Float32Array.from({ length: n }, (_, i) => i);

describe("mixing a clip", () => {
	test("lands on its place, stops at its end, adds to what is there", () => {
		const output = new Float32Array(500).fill(1);
		mixChannel({ output, source: ramp(1000), outputRate: RATE, sourceRate: RATE, start: 0.1, duration: 0.2, sourceTime: (t) => 0.05 + t, gain: 2 });
		expect(output[99]).toBe(1);
		expect(output[100]).toBeCloseTo(1 + 50 * 2, 3);
		expect(output[299]).toBeCloseTo(1 + 249 * 2, 3);
		expect(output[300]).toBe(1);
	});

	test("double speed and another sample rate", () => {
		const output = new Float32Array(200);
		mixChannel({ output, source: ramp(4000), outputRate: RATE, sourceRate: 2 * RATE, start: 0, duration: 0.2, sourceTime: (t) => t * 2, gain: 1 });
		expect(output[100]).toBeCloseTo(400, 2);
	});

	test("a changing gain is smooth and exact at both ends", () => {
		const output = new Float32Array(1000);
		mixChannel({ output, source: new Float32Array(1000).fill(1), outputRate: RATE, sourceRate: RATE, start: 0, duration: 1, sourceTime: (t) => t, gain: (t) => t });
		expect(output[0]).toBe(0);
		expect(output[500]).toBeCloseTo(0.5, 2);
		expect(output[999]).toBeCloseTo(0.999, 2);
	});

	test("two halves of a cut join without a gap or a doubled sample", () => {
		const output = new Float32Array(1000);
		const source = new Float32Array(1000).fill(1);
		const cut = 0.33333;
		for (const [start, duration] of [[0, cut], [cut, 1 - cut]] as const) {
			mixChannel({ output, source, outputRate: RATE, sourceRate: RATE, start, duration, sourceTime: (t) => t + start, gain: 1 });
		}
		expect([...output.slice(0, 999)].every((v) => Math.abs(v - 1) < 1e-6)).toBe(true);
	});
});

describe("decoding a part of a file", () => {
	test("sound that starts late keeps its delay; chunks that touch stay joined", () => {
		expect(chunkPosition({ timestamp: 0.05, from: 0, rate: 48000, cursor: null })).toBe(2400);
		expect(chunkPosition({ timestamp: 0.1000001, from: 0, rate: 48000, cursor: 4801 })).toBe(4801);
		expect(chunkPosition({ timestamp: 0.5, from: 0, rate: 48000, cursor: 4801 })).toBe(24000);
	});

	test("chunks are clipped to the part that was asked for", () => {
		const target = new Float32Array(4);
		copyChunk(target, Float32Array.of(1, 2, 3), -1);
		copyChunk(target, Float32Array.of(7, 8, 9), 3);
		copyChunk(target, Float32Array.of(5), 9);
		expect([...target]).toEqual([2, 3, 0, 7]);
	});

	test("near cuts share a decode, far ones don't", () => {
		const clusters = clusterRanges([{ from: 100, to: 110 }, { from: 0, to: 5 }, { from: 7, to: 9 }]);
		expect(clusters.map(({ from, to, items }) => [from, to, items.length])).toEqual([[0, 9, 2], [100, 110, 1]]);
	});
});

describe("sizes a video can have", () => {
	test("a phone photo makes a Full HD project, never an odd size", () => {
		expect(projectSizeForMedia({ type: "image", width: 3060, height: 4080 })).toEqual({ width: 1080, height: 1440 });
		expect(projectSizeForMedia({ type: "image", width: 500, height: 500 })).toEqual({ width: 1080, height: 1080 });
		const panorama = projectSizeForMedia({ type: "image", width: 10000, height: 1000 });
		expect(panorama).toEqual({ width: 3840, height: 384 });
		expect(projectSizeForMedia({ type: "video", width: 1919, height: 1079 })).toEqual({ width: 1920, height: 1080 });
		expect(projectSizeForMedia({ type: "video", width: 3840, height: 2160 })).toEqual({ width: 3840, height: 2160 });
	});

	test("exports are even and fit H.264", () => {
		expect(exportSizeFor({ width: 1079, height: 1919, shortSide: null })).toEqual({ width: 1080, height: 1920 });
		expect(exportSizeFor({ width: 1920, height: 1080, shortSide: 720 })).toEqual({ width: 1280, height: 720 });
		const huge = exportSizeFor({ width: 4080, height: 6120, shortSide: null });
		expect(Math.ceil(huge.width / 16) * Math.ceil(huge.height / 16)).toBeLessThanOrEqual(36864);
		expect(huge.width / huge.height).toBeCloseTo(4080 / 6120, 2);
	});
});
