// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { graphicSize } from "@/services/renderer/nodes/graphic-node";
import { strokeInset } from "../definitions/shared";

describe("the size a shape is drawn at", () => {
	test("a square is drawn sharp, at twice its size", () => {
		expect(graphicSize(1)).toEqual({ width: 512, height: 512, scale: 2 });
	});

	test("a bar is drawn in its own shape, its short side as in the square", () => {
		const wide = graphicSize(4);
		expect([wide.width, wide.height]).toEqual([2048, 512]);
		const tall = graphicSize(1 / 4);
		expect([tall.width, tall.height]).toEqual([512, 2048]);
	});

	test("a hairline or a broken size never makes a huge drawing", () => {
		for (const aspect of [0, 0.0001, 0.3, 1, 7, 500, Number.NaN, Number.POSITIVE_INFINITY]) {
			const { width, height, scale } = graphicSize(aspect);
			expect(Math.max(width, height) * scale).toBeLessThanOrEqual(2048);
			expect(Math.min(width, height) * scale).toBeGreaterThanOrEqual(128);
		}
	});
});

test("a border outside the shape has its room inside the drawing", () => {
	expect(strokeInset("inside", 10)).toBe(0);
	expect(strokeInset("center", 10)).toBe(5);
	expect(strokeInset("outside", 10)).toBe(10);
});
