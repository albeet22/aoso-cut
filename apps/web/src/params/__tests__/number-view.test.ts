import { describe, expect, test } from "bun:test";
import type { NumberParamDefinition } from "@/params";
import { getBuiltInElementParams } from "@/params/registry";
import { numberView, sliderView } from "@/params/number-view";

const of = (type: "text" | "video", key: string) =>
	getBuiltInElementParams({ type }).find((param) => param.key === key) as NumberParamDefinition;

describe("numbers in the clip settings", () => {
	test("size and opacity are shown in percent and kept as shares", () => {
		const size = numberView(of("video", "transform.scaleX"));
		expect(size.text(1)).toBe("100%");
		expect(size.text(0.333)).toBe("33%");
		expect(size.read("250%")).toBe(2.5);
		expect(size.read("80")).toBe(0.8);
		const opacity = numberView(of("video", "opacity"));
		expect(opacity.text(0.5)).toBe("50%");
		expect(opacity.read("170")).toBe(1);
		expect(opacity.read("-3")).toBe(0);
		expect(opacity.read("abc")).toBeNull();
	});

	test("units follow the number", () => {
		expect(numberView(of("video", "transform.rotate")).text(-45)).toBe("-45°");
		expect(numberView(of("video", "volume")).text(-6.5)).toBe("-6.5 dB");
		expect(numberView(of("video", "volume")).read("-12 dB")).toBe(-12);
		expect(numberView(of("video", "transform.positionX")).text(120)).toBe("120");
	});

	test("masks keep their own percent and multiplied limits", () => {
		const feather = { key: "f", label: "", type: "number", default: 0, min: 0, max: 200, step: 1, unit: "percent" } as NumberParamDefinition;
		expect(numberView(feather).text(100)).toBe("50%");
		expect(numberView(feather).read("25")).toBe(50);
		const width = { key: "w", label: "", type: "number", default: 0.5, min: 1, step: 1, displayMultiplier: 100 } as NumberParamDefinition;
		expect(numberView(width).text(0.5)).toBe("50%");
		expect(numberView(width).read("0")).toBe(0.01);
		expect(sliderView(width)).toBeNull();
		expect(sliderView(feather)).toMatchObject({ min: 0, max: 200 });
	});

	test("the size slider has 100% in the middle, and half as far from it as double", () => {
		const slider = sliderView(of("video", "transform.scaleX"));
		if (!slider) throw new Error("no slider");
		expect(slider.origin).toBeCloseTo(0);
		expect(slider.min).toBeCloseTo(-slider.max);
		expect(slider.position(0.5)).toBeCloseTo(-slider.position(2));
		expect(slider.value(1, true)).toBe(2);
		expect(slider.value(0.05, true)).toBe(1);
		// The keyboard moves one step at a time and is not pulled back.
		expect(slider.value(0.05, false)).toBe(1.04);
		expect(slider.position(50)).toBeCloseTo(slider.max);
	});

	test("every slider stays inside what its number allows", () => {
		for (const type of ["video", "text"] as const) {
			for (const param of getBuiltInElementParams({ type })) {
				if (param.type !== "number") continue;
				const slider = sliderView(param);
				if (!slider) continue;
				for (const end of [slider.min, slider.max]) {
					const kept = slider.value(end, false);
					expect(kept).toBeGreaterThanOrEqual(param.min);
					if (param.max !== undefined) expect(kept).toBeLessThanOrEqual(param.max);
					expect(slider.position(kept)).toBeCloseTo(end, 5);
				}
				expect(slider.step).toBeGreaterThanOrEqual(param.look?.ratio ? 0 : param.step);
				expect(slider.position(param.default)).toBeGreaterThanOrEqual(slider.min);
				expect(slider.position(param.default)).toBeLessThanOrEqual(slider.max);
			}
		}
	});

	test("volume snaps to its usual loudness only while dragged", () => {
		const slider = sliderView(of("video", "volume"));
		if (!slider) throw new Error("no slider");
		expect(slider.origin).toBe(0);
		expect(slider.value(0.4, true)).toBe(0);
		expect(slider.value(0.4, false)).toBe(0.4);
	});
});
