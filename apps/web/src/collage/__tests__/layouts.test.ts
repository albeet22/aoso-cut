import { describe, expect, test } from "bun:test";
import { COLLAGE_LAYOUTS, squareCell, withGap } from "../layouts";

describe("collage layouts", () => {
	test("cells tile the frame exactly", () => {
		for (const layout of COLLAGE_LAYOUTS) {
			const area = layout.cells.reduce((sum, cell) => sum + cell.w * cell.h, 0);
			expect(area).toBeCloseTo(1, 6);
			for (const cell of layout.cells) {
				expect(cell.x - cell.w / 2).toBeGreaterThanOrEqual(-1e-9);
				expect(cell.x + cell.w / 2).toBeLessThanOrEqual(1 + 1e-9);
				expect(cell.y - cell.h / 2).toBeGreaterThanOrEqual(-1e-9);
				expect(cell.y + cell.h / 2).toBeLessThanOrEqual(1 + 1e-9);
			}
		}
	});

	test("gap and square cells", () => {
		const canvas = { width: 1920, height: 1080 };
		const g = withGap({ x: 0.25, y: 0.5, w: 0.5, h: 1 }, 0.02, canvas);
		expect(g.h).toBeCloseTo(0.98, 6);
		expect(g.w * 1920).toBeCloseTo(0.5 * 1920 - 0.02 * 1080, 6);
		const s = squareCell({ x: 0.5, y: 0.5, w: 0.5, h: 1 }, canvas);
		expect(s.w * 1920).toBeCloseTo(s.h * 1080, 6);
	});
});
