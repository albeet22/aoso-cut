import { describe, expect, test } from "bun:test";
import { curvePoint, readTextCurve } from "../curve";

describe("curved text", () => {
	test("off at zero", () => {
		expect(readTextCurve({ "curve.amount": 0 })).toBeNull();
		expect(readTextCurve({ "curve.amount": 50, "curve.style": "wave" })).toEqual({ amount: 0.5, style: "wave" });
	});

	test("arc up: centre high, ends low and tilted outwards, symmetric", () => {
		const curve = { amount: 0.5, style: "arc" as const };
		const mid = curvePoint(curve, 0, 400, 50);
		const right = curvePoint(curve, 200, 400, 50);
		const left = curvePoint(curve, -200, 400, 50);
		expect(right.y).toBeGreaterThan(mid.y);
		expect(right.angle).toBeGreaterThan(0);
		expect(left.y).toBeCloseTo(right.y);
		expect(left.x).toBeCloseTo(-right.x);
		expect(mid.y + right.y).toBeCloseTo(0, 5);
	});

	test("arc down mirrors arc up", () => {
		const up = curvePoint({ amount: 0.4, style: "arc" }, 120, 400, 50);
		const down = curvePoint({ amount: -0.4, style: "arc" }, 120, 400, 50);
		expect(down.y).toBeCloseTo(-up.y);
		expect(down.angle).toBeCloseTo(-up.angle);
	});
});
