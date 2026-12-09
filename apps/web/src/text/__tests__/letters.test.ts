import { describe, expect, test } from "bun:test";
import { letterPose, letterTiming, letterUnits } from "../letters";

describe("letter animation", () => {
	test("latin splits into letters, arabic into words", () => {
		expect(letterUnits("Hi yo").filter((u) => !u.space).map((u) => u.text)).toEqual(["H", "i", "y", "o"]);
		expect(letterUnits("مرحبا بكم").filter((u) => !u.space).map((u) => u.text)).toEqual(["مرحبا", "بكم"]);
		expect(letterUnits("مرحبا بكم")[2].start).toBe(6);
	});

	test("entrance: hidden first, letters follow one another, at rest after", () => {
		const frame = (time: number) => ({ anim: { style: "pop" as const, speed: 1 }, time, duration: 4 });
		expect(letterPose(frame(0), 0, 5).alpha).toBe(0);
		const { stagger } = letterTiming(5, 4, 1);
		expect(stagger).toBeGreaterThan(0);
		const mid = letterPose(frame(0.2), 0, 5).scale;
		const later = letterPose(frame(0.2), 4, 5).scale;
		expect(mid).toBeGreaterThan(later);
		expect(letterPose(frame(3), 4, 5)).toEqual({ dx: 0, dy: 0, rotate: 0, scale: 1, alpha: 1 });
	});

	test("out plays at the end only when asked", () => {
		const end = { anim: { style: "rise" as const, speed: 1, out: true }, time: 4, duration: 4 };
		expect(letterPose(end, 2, 5).alpha).toBe(0);
		expect(letterPose({ ...end, anim: { ...end.anim, out: false } }, 2, 5).alpha).toBe(1);
	});

	test("timing fits short clips", () => {
		const { length, stagger } = letterTiming(40, 1, 1);
		expect(length + stagger * 39).toBeLessThanOrEqual(0.5 + 1e-9);
	});

	test("loops move", () => {
		const a = letterPose({ anim: { style: "wave", speed: 1 }, time: 0.3, duration: 4 }, 0, 3);
		expect(Math.abs(a.dy)).toBeGreaterThan(0);
	});
});

import { startsRightToLeft } from "../letters";
test("direction follows the first letter", () => {
	expect(startsRightToLeft("مرحبا Hello")).toBe(true);
	expect(startsRightToLeft("Hello مرحبا")).toBe(false);
	expect(startsRightToLeft("123 مرحبا")).toBe(true);
});
