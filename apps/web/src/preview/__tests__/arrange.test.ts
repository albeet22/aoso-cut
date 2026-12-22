import { describe, expect, test } from "bun:test";
import { moveToSide, shortTurn, sizeFor } from "@/preview/arrange";

const frame = { width: 1080, height: 1920 };

describe("how large a clip is in the frame", () => {
	// A wide picture at 100% is as wide as an upright frame.
	const wide = { width: 1080, height: 607.5 };

	test("whole picture, or the frame covered", () => {
		expect(sizeFor({ mode: "fit", size: wide, frame })).toBe(1);
		const fill = sizeFor({ mode: "fill", size: wide, frame });
		expect(fill * wide.height).toBeGreaterThanOrEqual(frame.height);
		expect(fill).toBeLessThan(3.18);
	});

	test("a picture turned on its side is measured on its side", () => {
		const fit = sizeFor({ mode: "fit", size: wide, frame, rotation: 90 });
		expect(fit).toBe(1.77);
		expect(fit * wide.width).toBeLessThanOrEqual(frame.height);
		expect(sizeFor({ mode: "fit", size: wide, frame, rotation: 180 })).toBe(1);
		expect(sizeFor({ mode: "fit", size: wide, frame, rotation: -90 })).toBe(fit);
		expect(sizeFor({ mode: "fit", size: { width: 0, height: 10 }, frame })).toBe(1);
	});
});

describe("against a side of the frame", () => {
	const bounds = { cx: 540, cy: 960, width: 200, height: 100, rotation: 0 };

	test("each side and the middle", () => {
		expect(moveToSide({ bounds, frame, side: "left" })).toEqual({ x: -440, y: 0 });
		expect(moveToSide({ bounds, frame, side: "right" })).toEqual({ x: 440, y: 0 });
		expect(moveToSide({ bounds, frame, side: "top" })).toEqual({ x: 0, y: -910 });
		expect(moveToSide({ bounds, frame, side: "bottom" })).toEqual({ x: 0, y: 910 });
		expect(moveToSide({ bounds: { ...bounds, cx: 100, cy: 80 }, frame, side: "center" })).toEqual({ x: 440, y: 0 });
		expect(moveToSide({ bounds: { ...bounds, cx: 100, cy: 80 }, frame, side: "middle" })).toEqual({ x: 0, y: 880 });
	});

	test("a turned or mirrored clip touches with its real edge", () => {
		const turned = moveToSide({ bounds: { ...bounds, rotation: 90 }, frame, side: "left" });
		expect(turned.x).toBeCloseTo(-490);
		expect(moveToSide({ bounds: { ...bounds, width: -200 }, frame, side: "left" })).toEqual({ x: -440, y: 0 });
	});

	test("a turn is the short way round", () => {
		expect(shortTurn(270)).toBe(-90);
		expect(shortTurn(180)).toBe(180);
		expect(shortTurn(-190)).toBe(170);
		expect(shortTurn(450)).toBe(90);
		expect(shortTurn(360)).toBe(0);
	});
});
