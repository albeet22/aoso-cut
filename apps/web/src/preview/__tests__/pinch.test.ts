import { describe, expect, test } from "bun:test";
import { type Fingers, pinch } from "@/preview/pinch";

const from: Fingers = [{ x: 400, y: 500 }, { x: 600, y: 500 }];
const base = { from, center: { x: 500, y: 500 }, rotate: 0 };

describe("two fingers on the picture", () => {
	test("spreading them makes the clip larger, around the spot between them", () => {
		const { scale, rotate, move } = pinch({ ...base, center: { x: 520, y: 500 }, to: [{ x: 300, y: 500 }, { x: 700, y: 500 }] });
		expect(scale).toBe(2);
		expect(rotate).toBe(0);
		expect(move).toEqual({ x: 20, y: 0 });
	});

	test("an unsteady hand does not turn it; a real turn starts from where it was", () => {
		const turned = (degrees: number) => {
			const [x, y] = [100 * Math.cos((degrees * Math.PI) / 180), 100 * Math.sin((degrees * Math.PI) / 180)];
			return pinch({ ...base, rotate: 20, to: [{ x: 500 - x, y: 500 - y }, { x: 500 + x, y: 500 + y }] }).rotate;
		};
		expect(turned(5)).toBe(20);
		expect(turned(8)).toBeCloseTo(21);
		expect(turned(37)).toBeCloseTo(50);
		// Close to upright it settles there.
		expect(turned(-26)).toBe(0);
	});

	test("moving both moves it", () => {
		expect(pinch({ ...base, to: [{ x: 430, y: 480 }, { x: 630, y: 480 }] }).move).toEqual({ x: 30, y: -20 });
	});

	test("fingers on one spot do not break it", () => {
		const spot = { x: 500, y: 500 };
		expect(Number.isFinite(pinch({ ...base, from: [spot, spot], to: from }).scale)).toBe(true);
		expect(pinch({ ...base, to: [spot, spot] }).scale).toBeGreaterThan(0);
	});
});
