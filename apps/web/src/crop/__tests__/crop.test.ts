import { describe, expect, test } from "bun:test";
import { type ClipCrop, cropToRatio, croppedSize, dragCrop, insideCrop, NO_CROP, outsideCrop } from "@/crop/crop";

const wide = { width: 1920, height: 1080 };
const shape = (crop: ClipCrop) => {
	const { width, height } = croppedSize(wide, crop);
	return width / height;
};
const isInside = (crop: ClipCrop) => Object.values(crop).every((side) => side >= -1e-9) && crop.left + crop.right < 1 && crop.top + crop.bottom < 1;

describe("cropping", () => {
	test("a shape is as large as the picture allows and stays in the middle", () => {
		const tall = cropToRatio(NO_CROP, 9 / 16, wide);
		expect(shape(tall)).toBeCloseTo(9 / 16, 2);
		expect(tall.top).toBe(0);
		expect(tall.left).toBeCloseTo(tall.right);
		const film = cropToRatio({ left: 0.6, top: 0, right: 0, bottom: 0 }, 2.39, wide);
		expect(shape(film)).toBeCloseTo(2.39, 1);
		expect(film.left).toBe(0);
	});

	test("handles pull their own sides, and stop at the edge", () => {
		const pulled = dragCrop({ crop: NO_CROP, handle: { x: 1, y: 0 }, dx: -0.25, dy: 0.5, ratio: null, size: wide });
		expect(pulled).toEqual({ left: 0, top: 0, right: 0.25, bottom: 0 });
		expect(dragCrop({ crop: pulled, handle: { x: 1, y: 0 }, dx: 3, dy: 0, ratio: null, size: wide }).right).toBe(0);
		const least = dragCrop({ crop: NO_CROP, handle: { x: 1, y: 1 }, dx: -5, dy: -5, ratio: null, size: wide });
		expect(1 - least.right).toBeCloseTo(0.05);
	});

	test("the box moves whole and stays inside", () => {
		const box = { left: 0.2, top: 0.2, right: 0.4, bottom: 0.4 };
		const moved = dragCrop({ crop: box, handle: { x: 0, y: 0 }, dx: 0.9, dy: -0.9, ratio: null, size: wide });
		expect(moved.right).toBeCloseTo(0);
		expect(moved.left).toBeCloseTo(0.6);
		expect(moved.top).toBe(0);
	});

	test("a kept shape is kept by every handle, wherever it is pulled", () => {
		const start = cropToRatio(NO_CROP, 1, wide);
		for (const x of [-1, 0, 1] as const) {
			for (const y of [-1, 0, 1] as const) {
				if (x === 0 && y === 0) continue;
				for (const pull of [-0.9, -0.2, 0.1, 0.9]) {
					const crop = dragCrop({ crop: start, handle: { x, y }, dx: pull, dy: pull, ratio: 1, size: wide });
					expect(isInside(crop)).toBe(true);
					expect(shape(crop)).toBeCloseTo(1, 1);
				}
			}
		}
	});

	test("places go in and out again", () => {
		const crop = { left: 0.5, top: 0.1, right: 0, bottom: 0.1 };
		expect(insideCrop({ x: 0.75, y: 0.5 }, crop)).toEqual({ x: 0.5, y: 0.5 });
		const back = outsideCrop(insideCrop({ x: 0.3, y: 0.9 }, crop), crop);
		expect(back.x).toBeCloseTo(0.3);
		expect(back.y).toBeCloseTo(0.9);
	});
});
