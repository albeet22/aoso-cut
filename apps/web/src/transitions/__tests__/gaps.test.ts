// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { getTransitionDefinition, TRANSITIONS } from "../definitions";
import { behindAt, fillsFrame, opensGaps } from "../gaps";

const definition = (id: string) => {
	const found = getTransitionDefinition(id);
	if (!found) throw new Error(`No transition ${id}`);
	return found;
};

describe("transitions that move both clips off the frame", () => {
	test("spins, flips and spaced slides open gaps; fades, pushes and masks don't", () => {
		for (const id of ["spin", "spin-90", "flip", "squeeze", "blur-slide-left", "x-zoom-slide-up", "whip-pan"]) {
			expect([id, opensGaps(definition(id))]).toEqual([id, true]);
		}
		for (const id of ["dissolve", "dip-black", "flash-black", "push-left", "circle-close", "wipe-left", "x-shape-moon-close"]) {
			expect([id, opensGaps(definition(id))]).toEqual([id, false]);
		}
	});

	test("the copy shows only while such a transition runs, and is gone at its end", () => {
		const spin = definition("spin-90");
		expect(behindAt(spin, 0.5)).toBe(1);
		expect(behindAt(spin, 0.999)).toBeLessThan(0.01);
		expect(behindAt(spin, 1)).toBe(0);
		expect(behindAt(definition("dissolve"), 0.5)).toBe(0);
		for (const t of TRANSITIONS) for (const p of [0, 0.3, 0.9]) expect(behindAt(t, p)).toBeWithin(0, 1.0001);
	});
});

describe("clips that fill the frame", () => {
	const canvas = { width: 1920, height: 1080 };
	const still = { position: { x: 0, y: 0 }, rotate: 0 };
	test("a full or cropped clip fills it", () => {
		expect(fillsFrame({ transform: still, width: 1920, height: 1080, canvas })).toBe(true);
		expect(fillsFrame({ transform: still, width: 1919, height: 1080, canvas })).toBe(true);
		expect(fillsFrame({ transform: { position: { x: 200, y: 0 }, rotate: 0 }, width: 2400, height: 1350, canvas })).toBe(true);
	});
	test("a picture in picture, a barred or a tilted clip doesn't", () => {
		expect(fillsFrame({ transform: still, width: 640, height: 360, canvas })).toBe(false);
		expect(fillsFrame({ transform: still, width: 608, height: 1080, canvas })).toBe(false);
		expect(fillsFrame({ transform: { position: { x: 0, y: 0 }, rotate: 10 }, width: 1920, height: 1080, canvas })).toBe(false);
		expect(fillsFrame({ transform: { position: { x: 0, y: 0 }, rotate: 10 }, width: 1920 * 1.4, height: 1080 * 1.4, canvas })).toBe(true);
	});
});
