// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { ChipMap, drawInPieces, forgetPictures, piecesFor } from "../chip";

/** Remembers which rows of the target were drawn. */
function fakeGl() {
	const rows: Array<[number, number]> = [];
	let scissor: [number, number] | null = null;
	const gl = {
		TRIANGLE_STRIP: 5,
		SCISSOR_TEST: 3089,
		enable: () => {},
		disable: () => {
			scissor = null;
		},
		scissor: (_x: number, y: number, _w: number, h: number) => {
			scissor = [y, h];
		},
		drawArrays: () => rows.push(scissor ?? [0, -1]),
		flush: () => {},
	};
	return { gl: gl as unknown as WebGL2RenderingContext, rows };
}

describe("work for the graphics chip", () => {
	test("light effects go in one piece, heavy ones in several", () => {
		expect(piecesFor({ width: 1080, height: 1920, looks: 5 })).toBe(1);
		expect(piecesFor({ width: 1080, height: 1920, looks: 81 })).toBe(4);
		expect(piecesFor({ width: 64, height: 2, looks: 1e9 })).toBe(2);
	});

	test("the pieces cover every row once", () => {
		const { gl, rows } = fakeGl();
		drawInPieces(gl, { width: 1080, height: 1919, looks: 128 });
		expect(rows.length).toBeGreaterThan(3);
		let next = 0;
		for (const [from, height] of rows) {
			expect(from).toBe(next);
			next = from + height;
		}
		expect(next).toBe(1919);
	});

	test("one piece is drawn without cutting", () => {
		const { gl, rows } = fakeGl();
		drawInPieces(gl, { width: 100, height: 100, looks: 5 });
		expect(rows).toEqual([[0, -1]]);
	});

	test("pictures on the old chip are forgotten with it", () => {
		const map = new ChipMap<object, number>();
		const key = {};
		map.set(key, 1);
		expect(map.get(key)).toBe(1);
		forgetPictures();
		expect(map.get(key)).toBeUndefined();
	});
});
