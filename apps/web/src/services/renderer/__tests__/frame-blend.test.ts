import { describe, expect, test } from "bun:test";
import { blendWeight, shouldBlend, speedAt } from "../frame-blend";

describe("smooth slow motion", () => {
	test("detects slowed clips", () => {
		expect(speedAt(undefined, 0)).toBe(1);
		expect(speedAt({ rate: 0.5 }, 1000)).toBeCloseTo(0.5, 3);
		expect(shouldBlend({ rate: 0.5 }, 0)).toBe(true);
		expect(shouldBlend({ rate: 0.5, smooth: false }, 0)).toBe(false);
		expect(shouldBlend({ rate: 2 }, 0)).toBe(false);
		expect(shouldBlend(undefined, 0)).toBe(false);
	});

	test("weight between neighbouring frames", () => {
		expect(blendWeight(1.0, 1.0, 1.04)).toBe(0);
		expect(blendWeight(1.02, 1.0, 1.04)).toBeCloseTo(0.5, 6);
		expect(blendWeight(2, 1.0, 1.04)).toBe(1);
		expect(blendWeight(1, 1, 1)).toBe(0);
	});
});
