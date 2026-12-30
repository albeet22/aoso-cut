// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { TCanvasSize } from "@/project/types";

/** Short side of the picture drawn for a phone's preview, a few centimetres wide. */
const PHONE_SHORT_SIDE = 720;
/** While the battery saver is on. */
const SAVER_SHORT_SIDE = 480;

/**
 * The size the preview is drawn at. A phone showing a 4K project would
 * otherwise draw nine times the pixels it can show, for every frame.
 */
export function previewSizeFor({ canvas, phone, saver }: { canvas: TCanvasSize; phone: boolean; saver: boolean }): TCanvasSize {
	const short = Math.min(canvas.width, canvas.height);
	const wanted = saver ? SAVER_SHORT_SIDE : PHONE_SHORT_SIDE;
	if (!phone || short <= wanted) return canvas;
	const scale = wanted / short;
	const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
	return { width: even(canvas.width), height: even(canvas.height) };
}
