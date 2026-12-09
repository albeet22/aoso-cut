// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Collage layouts (pure, tested): cells as canvas fractions, shrunk by a
 * gap so the background shows between them.
 */
import type { LayoutCell } from "@/layouts/layouts";

export interface CollageLayout {
	id: string;
	name: string;
	cells: LayoutCell[];
}

const c = (x: number, y: number, w: number, h: number): LayoutCell => ({ x, y, w, h });

function grid(cols: number, rows: number): LayoutCell[] {
	const cells: LayoutCell[] = [];
	for (let r = 0; r < rows; r++) {
		for (let k = 0; k < cols; k++) cells.push(c((k + 0.5) / cols, (r + 0.5) / rows, 1 / cols, 1 / rows));
	}
	return cells;
}

export const COLLAGE_LAYOUTS: CollageLayout[] = [
	{ id: "two-side", name: "2 side by side", cells: grid(2, 1) },
	{ id: "two-stack", name: "2 stacked", cells: grid(1, 2) },
	{ id: "three-cols", name: "3 columns", cells: grid(3, 1) },
	{ id: "three-rows", name: "3 rows", cells: grid(1, 3) },
	{ id: "one-two", name: "1 + 2", cells: [c(0.25, 0.5, 0.5, 1), c(0.75, 0.25, 0.5, 0.5), c(0.75, 0.75, 0.5, 0.5)] },
	{ id: "two-one", name: "2 + 1", cells: [c(0.25, 0.25, 0.5, 0.5), c(0.25, 0.75, 0.5, 0.5), c(0.75, 0.5, 0.5, 1)] },
	{ id: "grid-4", name: "2 × 2", cells: grid(2, 2) },
	{
		id: "big-three",
		name: "1 big + 3",
		cells: [c(1 / 3, 0.5, 2 / 3, 1), c(5 / 6, 1 / 6, 1 / 3, 1 / 3), c(5 / 6, 0.5, 1 / 3, 1 / 3), c(5 / 6, 5 / 6, 1 / 3, 1 / 3)],
	},
	{
		id: "mosaic-5",
		name: "2 + 3",
		cells: [c(0.25, 0.25, 0.5, 0.5), c(0.75, 0.25, 0.5, 0.5), c(1 / 6, 0.75, 1 / 3, 0.5), c(0.5, 0.75, 1 / 3, 0.5), c(5 / 6, 0.75, 1 / 3, 0.5)],
	},
	{ id: "grid-6", name: "3 × 2", cells: grid(3, 2) },
	{ id: "grid-9", name: "3 × 3", cells: grid(3, 3) },
];

export type CellShape = "rectangle" | "ellipse" | "heart" | "diamond";

/** A cell shrunk so neighbours are `gap` canvas-heights apart (half a gap at the edges too). */
export function withGap(cell: LayoutCell, gap: number, canvas: { width: number; height: number }): LayoutCell {
	const gx = (gap * canvas.height) / canvas.width;
	const gy = gap;
	return { ...cell, w: Math.max(0.02, cell.w - gx), h: Math.max(0.02, cell.h - gy) };
}

/** Square cells for round/heart/diamond shapes, so they aren't stretched. */
export function squareCell(cell: LayoutCell, canvas: { width: number; height: number }): LayoutCell {
	const side = Math.min(cell.w * canvas.width, cell.h * canvas.height);
	return { ...cell, w: side / canvas.width, h: side / canvas.height };
}
