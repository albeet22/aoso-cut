import { describe, expect, test } from "bun:test";
import { takeBackgroundOut } from "@/services/renderer/see-through";

/** What a colour at this strength looks like over a solid background. */
const over = (color: number[], alpha: number, back: number) => color.map((value) => Math.round(value * alpha + back * (1 - alpha)));
const picture = (pixels: number[][]) => new Uint8ClampedArray(pixels.flatMap((pixel) => [...pixel, 255]));

describe("a picture without its background", () => {
	test("finds the colour and how solid it is", () => {
		const cases = [
			{ color: [200, 100, 50], alpha: 1 },
			{ color: [200, 100, 50], alpha: 0.5 },
			{ color: [255, 255, 255], alpha: 0.25 },
			{ color: [0, 0, 0], alpha: 0.75 },
			{ color: [9, 9, 9], alpha: 0 },
		];
		const black = picture(cases.map(({ color, alpha }) => over(color, alpha, 0)));
		const white = picture(cases.map(({ color, alpha }) => over(color, alpha, 255)));
		takeBackgroundOut(black, white);
		cases.forEach(({ color, alpha }, i) => {
			expect(Math.abs(black[i * 4 + 3] - alpha * 255)).toBeLessThanOrEqual(1);
			if (alpha === 0) return;
			color.forEach((value, k) => expect(Math.abs(black[i * 4 + k] - value)).toBeLessThanOrEqual(3));
		});
	});
});
