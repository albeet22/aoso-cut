import { describe, expect, test } from "bun:test";
import { elementPan, panChannelGain } from "@/timeline/track-mix";
import { LoudnessMeter, powerToLufs } from "../loudness";

describe("loudness", () => {
	test("summed channel power 1.0 is -0.691 LUFS", () => {
		expect(powerToLufs(1)).toBeCloseTo(-0.691, 3);
	});

	test("steady level reads the same on every scale; gating ignores silence", () => {
		const meter = new LoudnessMeter();
		const power = 10 ** ((-20 + 0.691) / 10);
		for (let t = 0; t < 5; t += 0.02) meter.push(t, power);
		expect(meter.momentary(4.99)).toBeCloseTo(-20, 1);
		expect(meter.shortTerm(4.99)).toBeCloseTo(-20, 1);
		for (let t = 5; t < 8; t += 0.02) meter.push(t, 0);
		expect(meter.integrated()).toBeCloseTo(-20, 0);
		expect(meter.momentary(8)).toBe(Number.NEGATIVE_INFINITY);
	});

	test("reset clears", () => {
		const meter = new LoudnessMeter();
		meter.push(0, 1);
		meter.push(0.2, 1);
		meter.reset();
		expect(meter.integrated()).toBe(Number.NEGATIVE_INFINITY);
	});
});

describe("pan", () => {
	test("balance law keeps the centre at full level", () => {
		expect(panChannelGain(0, 0)).toBe(1);
		expect(panChannelGain(0.5, 0)).toBe(0.5);
		expect(panChannelGain(0.5, 1)).toBe(1);
		expect(panChannelGain(-1, 1)).toBe(0);
	});

	test("clip and track pan add up and are clamped", () => {
		expect(elementPan({ pan: 0.7, mixPan: 0.6 })).toBe(1);
		expect(elementPan({ pan: -0.2 })).toBe(-0.2);
		expect(elementPan({})).toBe(0);
	});
});
