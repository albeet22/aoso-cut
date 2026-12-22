// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { TextElement } from "@/timeline";
import { getTextMeasurementContext, measureTextElement } from "./measure-element";
import { MIN_FONT_SIZE } from "./typography";

type Canvas = { width: number; height: number };

/** The share of the frame a new text may take. */
const MAX_WIDTH = 0.96;
const MAX_HEIGHT = 0.45;
const MAX_LINES = 3;

/**
 * The font size for a text that is about to be added. Sizes count the frame's
 * height, and styles are drawn for a wide frame; on a tall one the same number
 * would be nearly twice as wide as the frame. So a tall frame starts from its
 * width, and the size comes down until the longest word and the whole text fit.
 */
export function fitFontSize({
	params,
	canvas,
	maxWidth = MAX_WIDTH,
	maxLines = MAX_LINES,
}: {
	params: TextElement["params"];
	canvas: Canvas;
	/** Share of the frame's width it may take. */
	maxWidth?: number;
	maxLines?: number;
}): number {
	const wanted = typeof params.fontSize === "number" ? params.fontSize : 15;
	let size = wanted * Math.min(1, canvas.width / canvas.height);
	const ctx = getTextMeasurementContext();
	for (let i = 0; i < 16; i++) {
		const { visualRect, lines } = measureTextElement({
			element: { params: { ...params, wrap: true, fontSize: size }, animations: undefined },
			canvasWidth: canvas.width,
			canvasHeight: canvas.height,
			localTime: 0,
			ctx,
		});
		const own = String(params.content ?? "").split("\n").length;
		const tooWide = visualRect.width / (canvas.width * maxWidth);
		const tooTall = visualRect.height / (canvas.height * MAX_HEIGHT);
		if (tooWide <= 1 && tooTall <= 1 && lines.length <= Math.max(maxLines, own)) break;
		// Fewer lines need less width each, so step down rather than jump.
		size *= tooWide > 1 ? Math.max(0.6, 0.995 / tooWide) : 0.92;
		if (size <= MIN_FONT_SIZE) break;
	}
	return Math.max(MIN_FONT_SIZE, Math.round(size * 10) / 10);
}

/** The same params at a size that fits the frame. */
export function fitTextParams({ params, canvas }: { params: TextElement["params"]; canvas: Canvas }): TextElement["params"] {
	return { ...params, wrap: true, fontSize: fitFontSize({ params, canvas }) };
}
