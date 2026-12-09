// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Turns strokes drawn on the preview into a "drawing" graphic clip. */
import { encodeStrokes, type Point } from "./definitions/annotations";
import { DEFAULT_GRAPHIC_SOURCE_SIZE } from "./types";

export interface DrawnStrokes {
	/** Points in canvas pixels (0,0 = top left of the video frame). */
	strokes: Point[][];
	/** Line width in canvas pixels. */
	thickness: number;
}

/**
 * The graphic's square wraps the strokes; its params hold them in 0..1000 of
 * that square, and its transform puts the square back where it was drawn.
 */
export function drawingParams(
	{ strokes, thickness }: DrawnStrokes,
	canvas: { width: number; height: number },
): Record<string, number | string> | null {
	const points = strokes.flat();
	if (points.length === 0) return null;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const p of points) {
		minX = Math.min(minX, p.x);
		minY = Math.min(minY, p.y);
		maxX = Math.max(maxX, p.x);
		maxY = Math.max(maxY, p.y);
	}
	const side = Math.max(maxX - minX, maxY - minY) + thickness * 2 + 8;
	const cx = (minX + maxX) / 2;
	const cy = (minY + maxY) / 2;
	const left = cx - side / 2;
	const top = cy - side / 2;
	const normalized = strokes.map((stroke) =>
		stroke.map((p) => ({ x: ((p.x - left) / side) * 1000, y: ((p.y - top) / side) * 1000 })),
	);
	const scale = side / Math.min(canvas.width, canvas.height);
	return {
		path: encodeStrokes(normalized),
		thickness: Math.max(1, Math.round(((thickness * DEFAULT_GRAPHIC_SOURCE_SIZE) / side) * 10) / 10),
		"transform.positionX": Math.round(cx - canvas.width / 2),
		"transform.positionY": Math.round(cy - canvas.height / 2),
		"transform.scaleX": scale,
		"transform.scaleY": scale,
	};
}
