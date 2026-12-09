import { describe, expect, test } from "bun:test";
import { setSpectrum } from "@/audio-visual/spectrum-store";
import { formatTimer, levels, progress } from "../definitions/audio-reactive";

describe("sound and time graphics", () => {
	test("timer text", () => {
		expect(formatTimer(65, "clock")).toBe("1:05");
		expect(formatTimer(64.2, "clock")).toBe("1:05");
		expect(formatTimer(9.5, "seconds")).toBe("10");
		expect(formatTimer(-3, "clock")).toBe("0:00");
	});

	test("progress follows the clip", () => {
		expect(progress({ __t: 5, __d: 10 })).toBe(0.5);
		expect(progress({ __t: 12, __d: 10 })).toBe(1);
		expect(progress({})).toBeGreaterThan(0);
	});

	test("levels read the analysis at the timeline time, scaled by sensitivity", () => {
		const values = new Float32Array(30 * 2).fill(0.4);
		setSpectrum("k", { fps: 30, bands: 2, values, frames: 30 });
		expect(levels({ __T: 0.5, sensitivity: 200 }, 2)[0]).toBeCloseTo(0.8, 5);
		expect(levels({ __T: 0.5, sensitivity: 400 }, 2)[0]).toBe(1);
		setSpectrum("", null);
		expect(levels({ __T: 0.5 }, 2)[0]).toBe(0);
	});
});
