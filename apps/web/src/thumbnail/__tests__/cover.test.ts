import { describe, expect, test } from "bun:test";
import { coverCrop, layoutHeadline } from "../cover";

describe("cover image", () => {
	test("crops to fill and slides with the focus", () => {
		const c = coverCrop({ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, 0.5);
		expect(c.sh).toBeCloseTo(1080, 6);
		expect(c.sw).toBeCloseTo(607.5, 6);
		expect(c.sx).toBeCloseTo(960 - 303.75, 6);
		expect(coverCrop({ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, 0).sx).toBe(0);
		expect(coverCrop({ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, 1).sx).toBeCloseTo(1920 - 607.5, 6);
	});

	test("headline shrinks and wraps to fit", () => {
		const measure = (text: string, size: number) => text.length * size * 0.5;
		const fit = layoutHeadline(measure, "THIS IS A VERY LONG HEADLINE FOR A VIDEO", 400, 100, 3);
		expect(fit.lines.length).toBeLessThanOrEqual(3);
		for (const line of fit.lines) expect(measure(line, fit.size)).toBeLessThanOrEqual(400);
		expect(layoutHeadline(measure, "HI", 400, 100).size).toBe(100);
		expect(layoutHeadline(measure, "   ", 400, 100).lines).toEqual([]);
	});
});
