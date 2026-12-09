// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { DEFAULT_CLIP_STYLE, isStyled, paddedScaleFix, styleMetrics } from "@/clip-style/style";

test("styled or not", () => {
	expect(isStyled(DEFAULT_CLIP_STYLE)).toBe(false);
	expect(isStyled({ ...DEFAULT_CLIP_STYLE, radius: 20 })).toBe(true);
	expect(isStyled({ ...DEFAULT_CLIP_STYLE, shadow: true })).toBe(true);
});

test("a full circle uses half the short side; shadow makes room", () => {
	const m = styleMetrics({ ...DEFAULT_CLIP_STYLE, radius: 100, shadow: true }, 1920, 1080);
	expect(m.radius).toBe(540);
	expect(m.pad).toBeGreaterThan(0);
	expect(styleMetrics(DEFAULT_CLIP_STYLE, 1920, 1080).pad).toBe(0);
});

test("the picture keeps its size when the frame grows", () => {
	const canvas = { width: 1920, height: 1080 };
	const source = { width: 1920, height: 1080 };
	const pad = 50;
	const k = paddedScaleFix(canvas, source, pad);
	const contain = Math.min(canvas.width / (source.width + 2 * pad), canvas.height / (source.height + 2 * pad));
	expect(source.width * contain * k).toBeCloseTo(1920, 6);
	expect(paddedScaleFix(canvas, source, 0)).toBe(1);
});
