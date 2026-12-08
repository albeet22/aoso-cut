// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { buildCurve } from "@/grade/curves";
import { decodeLut, encodeLut, parseCube, resampleCube, sampleCube, CubeError } from "@/grade/cube";
import { bakeGradeLut, buildGradeFn, hslToRgb, rgbToHsl } from "@/grade/lut";
import { isGradeActive, LUT_SIZE } from "@/grade/types";
import { gradeKey } from "@/grade/apply";

const close = (a: number[], b: number[], eps = 0.01) => a.every((v, i) => Math.abs(v - b[i]) < eps);

function identityCube(size: number): string {
	const lines = [`TITLE "id"`, `LUT_3D_SIZE ${size}`];
	for (let b = 0; b < size; b++)
		for (let g = 0; g < size; g++)
			for (let r = 0; r < size; r++) lines.push(`${r / (size - 1)} ${g / (size - 1)} ${b / (size - 1)}`);
	return lines.join("\n");
}

describe("curves", () => {
	test("identity and passing through points", () => {
		const id = buildCurve(undefined);
		expect(id(0.3)).toBeCloseTo(0.3);
		const f = buildCurve([{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }]);
		expect(f(0.5)).toBeCloseTo(0.7);
		expect(f(0)).toBe(0);
		expect(f(1)).toBe(1);
	});
	test("monotone: never goes back down", () => {
		const f = buildCurve([{ x: 0, y: 0 }, { x: 0.2, y: 0.6 }, { x: 0.3, y: 0.62 }, { x: 1, y: 1 }]);
		let prev = -1;
		for (let x = 0; x <= 1; x += 0.01) {
			const y = f(x);
			expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
			prev = y;
		}
	});
});

describe("cube LUTs", () => {
	test("parse, resample and store round trip", () => {
		const lut = parseCube(identityCube(17));
		expect(lut.size).toBe(17);
		const big = resampleCube(lut);
		expect(big.size).toBe(LUT_SIZE);
		const out = [0, 0, 0];
		sampleCube(big, 0.2, 0.5, 0.9, out);
		expect(close(out, [0.2, 0.5, 0.9], 0.002)).toBe(true);
		const stored = encodeLut(big, "id");
		const back = decodeLut(stored);
		expect(back?.size).toBe(LUT_SIZE);
		sampleCube(back!, 0.7, 0.1, 0.4, out);
		expect(close(out, [0.7, 0.1, 0.4], 0.002)).toBe(true);
	});
	test("rejects bad files", () => {
		expect(() => parseCube("LUT_1D_SIZE 4\n0 0 0")).toThrow(CubeError);
		expect(() => parseCube("LUT_3D_SIZE 2\n0 0 0")).toThrow(CubeError);
	});
	test("an inverting LUT inverts, and lutAmount mixes", () => {
		const text = identityCube(2)
			.split("\n")
			.map((line) => (/^[\d.]/.test(line) ? line.split(" ").map((v) => String(1 - Number(v))).join(" ") : line))
			.join("\n");
		const lut = encodeLut(resampleCube(parseCube(text)), "invert");
		expect(close(buildGradeFn({ lut })([0.2, 0.4, 0.6]), [0.8, 0.6, 0.4])).toBe(true);
		expect(close(buildGradeFn({ lut, lutAmount: 0.5 })([0.2, 0.4, 0.6]), [0.5, 0.5, 0.5])).toBe(true);
	});
});

describe("grade", () => {
	test("empty grade is inactive and identity", () => {
		expect(isGradeActive({})).toBe(false);
		expect(isGradeActive({ curves: { master: [{ x: 0, y: 0 }, { x: 1, y: 1 }] } })).toBe(false);
		const table = bakeGradeLut({}, 5);
		// Corner (r=1,g=0,b=0) stays pure red.
		expect([...table.slice(4 * 4, 4 * 4 + 3)]).toEqual([255, 0, 0]);
	});
	test("warm highlights wheel warms whites more than blacks", () => {
		const fn = buildGradeFn({ wheels: { highlights: { x: 0.5, y: 0.5, luma: 0 } } });
		const white = fn([0.9, 0.9, 0.9]);
		const black = fn([0.05, 0.05, 0.05]);
		expect(white[0] - white[2]).toBeGreaterThan(0.05);
		expect(Math.abs(black[0] - black[2])).toBeLessThan(0.01);
	});
	test("shadow luma lifts blacks", () => {
		const fn = buildGradeFn({ wheels: { shadows: { x: 0, y: 0, luma: 1 } } });
		expect(fn([0, 0, 0])[0]).toBeGreaterThan(0.2);
		expect(fn([1, 1, 1])[0]).toBeCloseTo(1, 2);
	});
	test("HSL: desaturating greens leaves reds and greys alone", () => {
		const fn = buildGradeFn({ hsl: { green: { hue: 0, saturation: -100, lightness: 0 } } });
		const green = fn([0.2, 0.8, 0.2]);
		expect(Math.abs(green[0] - green[1])).toBeLessThan(0.02);
		expect(close(fn([0.8, 0.2, 0.2]), [0.8, 0.2, 0.2])).toBe(true);
		expect(close(fn([0.5, 0.5, 0.5]), [0.5, 0.5, 0.5])).toBe(true);
	});
	test("hsl conversion round trip", () => {
		const [h, s, l] = rgbToHsl(0.3, 0.6, 0.9);
		expect(close(hslToRgb(h, s, l), [0.3, 0.6, 0.9], 1e-6)).toBe(true);
	});
	test("grade key changes with the grade", () => {
		const a = gradeKey({ curves: { master: [{ x: 0.5, y: 0.6 }] } });
		const b = gradeKey({ curves: { master: [{ x: 0.5, y: 0.7 }] } });
		expect(a).not.toBe(b);
	});
});
