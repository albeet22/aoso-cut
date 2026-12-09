import { describe, expect, test } from "bun:test";
import { planAutoZoom, resampleCursor, zoomKeyframes } from "../auto-zoom";

/** Pointer path: rest at A, move to B, rest, move to C, rest. */
function path() {
	const samples = [];
	for (let t = 0; t <= 12; t += 0.05) {
		let x = 0.5;
		let y = 0.5;
		if (t < 1) [x, y] = [0.5, 0.5];
		else if (t < 1.5) [x, y] = [0.5 + (t - 1) * 0.6, 0.5 - (t - 1) * 0.6];
		else if (t < 5) [x, y] = [0.8, 0.2];
		else if (t < 5.5) [x, y] = [0.8 - (t - 5) * 1.0, 0.2 + (t - 5) * 1.0];
		else if (t < 9) [x, y] = [0.3, 0.7];
		else [x, y] = [0.3 + (t - 9) * 0.2, 0.7];
		samples.push({ t, x, y });
	}
	return samples;
}

describe("auto zoom", () => {
	test("resamples at 0.1s", () => {
		const r = resampleCursor([{ t: 0, x: 0.1, y: 0.2 }, { t: 0.25, x: 0.5, y: 0.5 }], 0.5);
		expect(r.map((s) => s.t)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
		expect(r[3].x).toBe(0.5);
	});

	test("zooms where the pointer settles after moving", () => {
		const segments = planAutoZoom(path(), { duration: 12 });
		expect(segments.length).toBe(2);
		expect(segments[0].x).toBeCloseTo(0.8, 1);
		expect(segments[0].y).toBeCloseTo(0.2, 1);
		expect(segments[0].start).toBeGreaterThan(1.1);
		expect(segments[0].start).toBeLessThan(1.6);
		expect(segments[1].x).toBeCloseTo(0.3, 1);
		expect(segments[1].end).toBeLessThanOrEqual(9.3);
		// The opening rest (before any movement) gets no zoom.
		expect(segments[0].start).toBeGreaterThan(1);
	});

	test("a still pointer gives no zoom", () => {
		const still = Array.from({ length: 100 }, (_, i) => ({ t: i * 0.1, x: 0.4, y: 0.4 }));
		expect(planAutoZoom(still, { duration: 10 })).toEqual([]);
	});

	test("keyframes zoom in, hold, and come back out without showing edges", () => {
		const keys = zoomKeyframes([{ start: 1, end: 4, x: 1, y: 0 }], {
			zoom: 2,
			ease: 0.5,
			canvas: { width: 1920, height: 1080 },
			source: { width: 1920, height: 1080 },
		});
		expect(keys.map((k) => k.time)).toEqual([1, 1.5, 4, 4.5]);
		expect(keys[0]).toMatchObject({ scale: 1, x: 0, y: 0 });
		// Focus on the top-right corner: clamped to the largest offset (half the extra width).
		expect(keys[1]).toMatchObject({ scale: 2, x: -960, y: 540 });
		expect(keys[3]).toMatchObject({ scale: 1, x: 0, y: 0 });
	});
});
