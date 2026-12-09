import { describe, expect, test } from "bun:test";
import {
	decodeStrokes,
	drawProgress,
	encodeStrokes,
	partialPolyline,
	polylineLength,
	wrapText,
} from "../definitions/annotations";
import { drawingParams } from "../drawing";

describe("annotations", () => {
	test("partial polyline stops at the right length", () => {
		const line = [
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ x: 10, y: 10 },
		];
		expect(polylineLength(line)).toBe(20);
		const half = partialPolyline(line, 0.5);
		expect(half[half.length - 1]).toEqual({ x: 10, y: 0 });
		const quarter = partialPolyline(line, 0.25);
		expect(quarter[quarter.length - 1]).toEqual({ x: 5, y: 0 });
		expect(partialPolyline(line, 0)).toEqual([]);
		expect(partialPolyline(line, 1)).toBe(line);
	});

	test("draw-in progress follows clip time", () => {
		expect(drawProgress({ drawIn: 1, __t: 0.5 })).toBe(0.5);
		expect(drawProgress({ drawIn: 1, __t: 3 })).toBe(1);
		expect(drawProgress({ drawIn: 0, __t: 0 })).toBe(1);
		// Thumbnails have no time: show the finished drawing.
		expect(drawProgress({ drawIn: 1 })).toBe(1);
	});

	test("strokes round-trip", () => {
		const strokes = [
			[
				{ x: 1, y: 2 },
				{ x: 300, y: 400 },
			],
			[{ x: 999, y: 0 }],
		];
		expect(decodeStrokes(encodeStrokes(strokes))).toEqual(strokes);
		expect(decodeStrokes("")).toEqual([]);
	});

	test("wraps words to the width", () => {
		const lines = wrapText((s) => s.length * 10, "one two three four", 105);
		expect(lines).toEqual(["one two", "three four"]);
	});

	test("a drawing lands where it was drawn", () => {
		const canvas = { width: 1920, height: 1080 };
		const params = drawingParams(
			{
				strokes: [
					[
						{ x: 1000, y: 500 },
						{ x: 1200, y: 600 },
					],
				],
				thickness: 10,
			},
			canvas,
		);
		expect(params).not.toBeNull();
		if (!params) return;
		expect(params["transform.positionX"]).toBe(1100 - 960);
		expect(params["transform.positionY"]).toBe(550 - 540);
		// 200px wide + 2×10 + 8 padding, shown at canvas height for scale 1.
		expect(params["transform.scaleX"]).toBeCloseTo(228 / 1080, 6);
		const [stroke] = decodeStrokes(String(params.path));
		expect(stroke[0].x).toBe(Math.round((14 / 228) * 1000));
		expect(drawingParams({ strokes: [], thickness: 4 }, canvas)).toBeNull();
	});
});
