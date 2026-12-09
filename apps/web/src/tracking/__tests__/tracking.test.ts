// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import {
	createTracker,
	estimateShift,
	type GrayFrame,
	sampleAt,
	smoothPath,
	stabilizationCorrections,
} from "@/tracking/core";

const W = 160;
const H = 90;

/** Smooth random texture (value noise), the same everywhere for a given offset. */
function texture(u: number, v: number): number {
	const hash = (x: number, y: number) => {
		const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
		return n - Math.floor(n);
	};
	const cell = 6;
	const x = u / cell;
	const y = v / cell;
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const fx = x - xi;
	const fy = y - yi;
	const sx = fx * fx * (3 - 2 * fx);
	const sy = fy * fy * (3 - 2 * fy);
	const a = hash(xi, yi);
	const b = hash(xi + 1, yi);
	const c = hash(xi, yi + 1);
	const d = hash(xi + 1, yi + 1);
	return 0.3 + 0.4 * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
}

/** A textured background shifted by (ox, oy), plus a marked square at (bx, by). */
function frame(ox: number, oy: number, bx?: number, by?: number): GrayFrame {
	const data = new Float32Array(W * H);
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) data[y * W + x] = texture(x - ox, y - oy);
	}
	if (bx !== undefined && by !== undefined) {
		for (let y = -5; y <= 5; y++) {
			for (let x = -5; x <= 5; x++) {
				const px = Math.round(bx) + x;
				const py = Math.round(by) + y;
				if (px >= 0 && py >= 0 && px < W && py < H) data[py * W + px] = x === 0 || y === 0 ? 0 : 1;
			}
		}
	}
	return { width: W, height: H, data };
}

describe("tracking", () => {
	test("follows an object moving across a still background", () => {
		const path = Array.from({ length: 30 }, (_, i) => ({ x: 30 + i * 3, y: 40 + Math.sin(i / 4) * 8 }));
		const tracker = createTracker(frame(0, 0, path[0].x, path[0].y), path[0].x, path[0].y, 15, 12);
		let worst = 0;
		for (let i = 1; i < path.length; i++) {
			const p = tracker.next(frame(0, 0, path[i].x, path[i].y));
			worst = Math.max(worst, Math.hypot(p.x - path[i].x, p.y - path[i].y));
		}
		expect(worst).toBeLessThanOrEqual(1.5);
	});
});

describe("stabilisation", () => {
	test("measures camera shake between frames", () => {
		const a = frame(0, 0);
		const b = frame(4, -3);
		const shift = estimateShift(a, b);
		expect(shift.dx).toBeCloseTo(4, 0);
		expect(shift.dy).toBeCloseTo(-3, 0);
	});

	test("corrections cancel jitter but keep a slow pan", () => {
		// Slow pan to the right with random-ish jitter.
		const jitter = [0, 3, -2, 4, -3, 2, -4, 3, -1, 2, -3, 4, -2, 1, -4, 3, 0, -2, 3, -1];
		const actual = jitter.map((j, i) => i * 2 + j);
		const shifts = actual.map((v, i) => ({ dx: i === 0 ? 0 : v - actual[i - 1], dy: 0 }));
		const { dx, zoom } = stabilizationCorrections(shifts, 160, 90, 3);
		const corrected = actual.map((v, i) => v + dx[i]);
		const roughness = (xs: number[]) =>
			xs.slice(2).reduce((s, v, i) => s + Math.abs(v - 2 * xs[i + 1] + xs[i]), 0);
		expect(roughness(corrected)).toBeLessThan(roughness(actual) * 0.35);
		expect(corrected[corrected.length - 1] - corrected[0]).toBeGreaterThan(25);
		expect(zoom).toBeGreaterThan(1);
		expect(zoom).toBeLessThan(1.3);
	});

	test("helpers", () => {
		expect(smoothPath([0, 0, 10, 0, 0], 1)[2]).toBeLessThan(10);
		expect(sampleAt([0, 1, 2], [0, 10, 20], 1.5)).toBe(15);
		expect(sampleAt([0, 1], [5, 7], -1)).toBe(5);
	});
});

describe("follow", () => {
	test("a text keeps its offset from the tracked point", async () => {
		const { trackedPointsOnCanvas, followAnimations } = await import("@/tracking/follow");
		const { resolveTransformAtTime } = await import("@/rendering/animation-values");
		const { TICKS_PER_SECOND } = await import("@/wasm");
		const T = TICKS_PER_SECOND;
		const video = {
			type: "video",
			id: "v",
			startTime: 0,
			duration: 4 * T,
			trimStart: 0,
			trimEnd: 0,
			params: { "transform.positionX": 0, "transform.positionY": 0, "transform.scaleX": 1, "transform.scaleY": 1 },
		} as never;
		// Object moves from the centre to the right edge in 4 s.
		const tracking = { times: [0, 1, 2, 3, 4], x: [0.5, 0.625, 0.75, 0.875, 1], y: [0.5, 0.5, 0.5, 0.5, 0.5], box: 0.1 };
		const points = trackedPointsOnCanvas({
			video,
			tracking,
			source: { width: 1920, height: 1080 },
			canvas: { width: 1920, height: 1080 },
		});
		expect(points.map((p) => p.x)).toEqual([0, 240, 480, 720, 960]);
		const text = {
			type: "text",
			id: "t",
			startTime: T,
			duration: 2 * T,
			trimStart: 0,
			trimEnd: 0,
			params: { "transform.positionX": 300, "transform.positionY": -100 },
		} as never;
		const animations = followAnimations({ target: text, points });
		expect(animations).not.toBeNull();
		const at = (seconds: number) =>
			resolveTransformAtTime({
				baseTransform: { position: { x: 300, y: -100 }, scaleX: 1, scaleY: 1, rotate: 0 },
				animations: animations ?? undefined,
				localTime: seconds * T,
			}).position;
		expect(at(0)).toEqual({ x: 300, y: -100 });
		expect(at(1).x).toBeCloseTo(540, 0);
		expect(at(2).x).toBeCloseTo(780, 0);
		expect(at(0.5).x).toBeCloseTo(420, 0);
	});
});

describe("auto reframe", () => {
	test("the crop follows a moving object and stays inside the frame", async () => {
		const { columnInterest, bestWindowCenter, cameraPath, cropFraction } = await import("@/tracking/reframe");
		const w = 160;
		const h = 90;
		const frameWith = (x: number) => {
			const data = new Float32Array(w * h).fill(0.4);
			for (let y = 30; y < 60; y++) for (let dx = -4; dx <= 4; dx++) if (x + dx >= 0 && x + dx < w) data[y * w + x + dx] = 1;
			return { width: w, height: h, data };
		};
		const fraction = cropFraction({ width: 1920, height: 1080 }, { width: 1080, height: 1920 });
		expect(fraction).toBeCloseTo(0.316, 2);
		const xs = Array.from({ length: 30 }, (_, i) => 20 + i * 4);
		const centers: number[] = [];
		let prev = null;
		for (const x of xs) {
			const f = frameWith(x);
			centers.push(bestWindowCenter(columnInterest(prev, f), fraction));
			prev = f;
		}
		const path = cameraPath(centers, fraction, 2, 0.02);
		// Late in the clip the object is on the right, early on the left.
		expect(path[25]).toBeGreaterThan(path[3] + 0.3);
		for (const c of path) {
			expect(c).toBeGreaterThanOrEqual(fraction / 2 - 1e-9);
			expect(c).toBeLessThanOrEqual(1 - fraction / 2 + 1e-9);
		}
		// Object at x=116 (0.725) is inside the crop around path[24].
		expect(Math.abs(path[24] - 116 / w)).toBeLessThan(fraction / 2);
	});
});

describe("reframe keyframes", () => {
	test("fills the tall canvas and pans within the picture", async () => {
		const { reframeElement } = await import("@/tracking/reframe-action");
		const { resolveTransformAtTime } = await import("@/rendering/animation-values");
		const { TICKS_PER_SECOND } = await import("@/wasm");
		const T = TICKS_PER_SECOND;
		const element = {
			type: "video",
			id: "v",
			startTime: 0,
			duration: 4 * T,
			trimStart: 0,
			trimEnd: 0,
			params: { "transform.positionX": 0, "transform.positionY": 0, "transform.scaleX": 1, "transform.scaleY": 1 },
		} as never;
		const canvas = { width: 1080, height: 1920 };
		const { params, animations } = reframeElement({
			element,
			asset: { width: 1920, height: 1080 } as never,
			canvas,
			times: [0, 1, 2, 3, 4],
			centers: [0.2, 0.3, 0.5, 0.7, 0.95],
		});
		// Cover: 1920×1080 into 1080×1920 → shown 3413 px wide.
		expect(params["transform.scaleX"]).toBeCloseTo(3.16, 1);
		const x = (s: number) =>
			resolveTransformAtTime({
				baseTransform: { position: { x: 0, y: 0 }, scaleX: 1, scaleY: 1, rotate: 0 },
				animations,
				localTime: s * T,
			}).position.x;
		const limit = (3413.33 - 1080) / 2;
		expect(x(2)).toBeCloseTo(0, 0);
		expect(x(0)).toBeLessThanOrEqual(limit + 0.5);
		expect(x(4)).toBeGreaterThanOrEqual(-limit - 0.5);
		expect(x(0)).toBeGreaterThan(x(4));
	});
});
