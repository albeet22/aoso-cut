// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { LAYOUT_PRESETS, placeInCell } from "@/layouts/layouts";

const canvas = { width: 1920, height: 1080 };
const video = { width: 1920, height: 1080 };

describe("layouts", () => {
	test("side by side fills each half and crops to it", () => {
		const left = placeInCell({ canvas, source: video, target: LAYOUT_PRESETS[0].cells[0] });
		expect(left.positionX).toBe(-480);
		expect(left.positionY).toBe(0);
		expect(left.scale).toBeCloseTo(1, 6);
		expect(left.crop?.width).toBeCloseTo(0.5, 6);
		expect(left.crop?.height).toBeCloseTo(1, 6);
	});

	test("a vertical phone video fills a 2x2 cell without bars", () => {
		const phone = { width: 1080, height: 1920 };
		const place = placeInCell({ canvas, source: phone, target: LAYOUT_PRESETS.find((p) => p.id === "grid")!.cells[3] });
		// Shown size must cover the 960x540 cell.
		const contain = Math.min(1920 / 1080, 1080 / 1920);
		expect(1080 * contain * place.scale).toBeGreaterThanOrEqual(960 - 1e-6);
		expect(1920 * contain * place.scale).toBeGreaterThanOrEqual(540 - 1e-6);
		expect(place.positionX).toBe(480);
		expect(place.positionY).toBe(270);
	});

	test("PiP insets are whole and small, inside the corner", () => {
		const preset = LAYOUT_PRESETS.find((p) => p.id === "pip-tr")!;
		const inset = placeInCell({ canvas, source: video, target: preset.cells[1] });
		expect(inset.crop).toBeNull();
		expect(inset.scale).toBeCloseTo(0.32, 6);
		expect(inset.positionX + (1920 * inset.scale) / 2).toBeLessThan(960);
		expect(inset.positionY - (1080 * inset.scale) / 2).toBeGreaterThan(-540);
	});

	test("every preset has one cell per clip", () => {
		for (const preset of LAYOUT_PRESETS) expect(preset.cells.length).toBe(preset.clips);
	});
});
