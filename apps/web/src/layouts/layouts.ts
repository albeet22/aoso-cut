// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Split-screen and picture-in-picture layouts. A layout is a list of cells in
 * canvas fractions; each selected clip fills its cell (cropped with a mask,
 * like other editors) or, for PiP insets, is shown whole and smaller.
 */
import type { Mask } from "@/masks/types";

export interface LayoutCell {
	/** Centre and size as fractions of the canvas (0..1, origin top-left). */
	x: number;
	y: number;
	w: number;
	h: number;
	/** Show the whole clip at this width fraction instead of filling the cell. */
	inset?: boolean;
}

export interface LayoutPreset {
	id: string;
	name: string;
	clips: number;
	cells: LayoutCell[];
}

const cell = (x: number, y: number, w: number, h: number, inset = false): LayoutCell => ({ x, y, w, h, inset });
const PIP = 0.32;
const M = 0.04;

export const LAYOUT_PRESETS: LayoutPreset[] = [
	{ id: "side", name: "Side by side", clips: 2, cells: [cell(0.25, 0.5, 0.5, 1), cell(0.75, 0.5, 0.5, 1)] },
	{ id: "stack", name: "Top and bottom", clips: 2, cells: [cell(0.5, 0.25, 1, 0.5), cell(0.5, 0.75, 1, 0.5)] },
	{
		id: "three",
		name: "Three columns",
		clips: 3,
		cells: [cell(1 / 6, 0.5, 1 / 3, 1), cell(0.5, 0.5, 1 / 3, 1), cell(5 / 6, 0.5, 1 / 3, 1)],
	},
	{
		id: "one-two",
		name: "One + two",
		clips: 3,
		cells: [cell(0.25, 0.5, 0.5, 1), cell(0.75, 0.25, 0.5, 0.5), cell(0.75, 0.75, 0.5, 0.5)],
	},
	{
		id: "grid",
		name: "Grid 2×2",
		clips: 4,
		cells: [cell(0.25, 0.25, 0.5, 0.5), cell(0.75, 0.25, 0.5, 0.5), cell(0.25, 0.75, 0.5, 0.5), cell(0.75, 0.75, 0.5, 0.5)],
	},
	{ id: "pip-tr", name: "PiP top right", clips: 2, cells: [cell(0.5, 0.5, 1, 1), cell(1 - M - PIP / 2, M + PIP / 2, PIP, PIP, true)] },
	{ id: "pip-br", name: "PiP bottom right", clips: 2, cells: [cell(0.5, 0.5, 1, 1), cell(1 - M - PIP / 2, 1 - M - PIP / 2, PIP, PIP, true)] },
	{ id: "pip-bl", name: "PiP bottom left", clips: 2, cells: [cell(0.5, 0.5, 1, 1), cell(M + PIP / 2, 1 - M - PIP / 2, PIP, PIP, true)] },
	{ id: "pip-tl", name: "PiP top left", clips: 2, cells: [cell(0.5, 0.5, 1, 1), cell(M + PIP / 2, M + PIP / 2, PIP, PIP, true)] },
];

export const LAYOUT_MASK_ID_PREFIX = "layout-";

export interface LayoutPlacement {
	positionX: number;
	positionY: number;
	scale: number;
	/** Crop to the cell (fractions of the clip's own size), or none. */
	crop: { width: number; height: number } | null;
}

/**
 * Where one clip goes. The renderer first fits a clip inside the canvas
 * ("contain"), then applies scale and an offset from the canvas centre in px.
 * Exported for tests.
 */
export function placeInCell({
	canvas,
	source,
	target,
}: {
	canvas: { width: number; height: number };
	source: { width: number; height: number };
	target: LayoutCell;
}): LayoutPlacement {
	const contain = Math.min(canvas.width / source.width, canvas.height / source.height);
	const baseW = source.width * contain;
	const baseH = source.height * contain;
	const cellW = target.w * canvas.width;
	const cellH = target.h * canvas.height;
	const positionX = (target.x - 0.5) * canvas.width;
	const positionY = (target.y - 0.5) * canvas.height;
	if (target.inset) {
		const scale = Math.min(cellW / baseW, cellH / baseH);
		// Keep a PiP inset inside the canvas edge with the same margin.
		return { positionX, positionY, scale, crop: null };
	}
	const scale = Math.max(cellW / baseW, cellH / baseH);
	const width = Math.min(1, cellW / (baseW * scale));
	const height = Math.min(1, cellH / (baseH * scale));
	const crop = width > 0.999 && height > 0.999 ? null : { width, height };
	return { positionX, positionY, scale, crop };
}

export function buildLayoutMask(crop: { width: number; height: number }): Mask {
	return {
		id: `${LAYOUT_MASK_ID_PREFIX}${Math.random().toString(36).slice(2, 10)}`,
		type: "rectangle",
		params: {
			centerX: 0,
			centerY: 0,
			width: crop.width,
			height: crop.height,
			rotation: 0,
			scale: 1,
			feather: 0,
			inverted: false,
			strokeColor: "#ffffff",
			strokeWidth: 0,
			strokeAlign: "inside",
		},
	} as Mask;
}
