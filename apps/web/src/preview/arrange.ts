// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { ElementBounds } from "./element-bounds";

type Size = { width: number; height: number };

/** Lying on its side: a quarter turn, or closer to one than to none. */
function isSideways(rotation: number): boolean {
	return Math.abs(Math.round(rotation / 90)) % 2 === 1;
}

/**
 * How large a clip has to be to show whole inside the frame, or to cover it.
 * `size` is the clip at 100%.
 */
export function sizeFor({
	mode,
	size,
	frame,
	rotation = 0,
}: {
	mode: "fit" | "fill";
	size: Size;
	frame: Size;
	rotation?: number;
}): number {
	const across = isSideways(rotation) ? size.height : size.width;
	const down = isSideways(rotation) ? size.width : size.height;
	if (across <= 0 || down <= 0) return 1;
	const pick = mode === "fit" ? Math.min : Math.max;
	const share = pick(frame.width / across, frame.height / down);
	// Rounded the way that leaves no gap at the edge, or cuts nothing off.
	const round = mode === "fit" ? Math.floor : Math.ceil;
	return round(Number((share * 100).toFixed(4))) / 100;
}

export type FrameSide = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** How far to move a clip so that it touches this side of the frame, or sits in its middle. */
export function moveToSide({
	bounds,
	frame,
	side,
}: {
	bounds: ElementBounds;
	frame: Size;
	side: FrameSide;
}): { x: number; y: number } {
	const angle = (bounds.rotation * Math.PI) / 180;
	const cos = Math.abs(Math.cos(angle));
	const sin = Math.abs(Math.sin(angle));
	const width = Math.abs(bounds.width);
	const height = Math.abs(bounds.height);
	const halfAcross = (width * cos + height * sin) / 2;
	const halfDown = (width * sin + height * cos) / 2;
	switch (side) {
		case "left":
			return { x: halfAcross - bounds.cx, y: 0 };
		case "center":
			return { x: frame.width / 2 - bounds.cx, y: 0 };
		case "right":
			return { x: frame.width - halfAcross - bounds.cx, y: 0 };
		case "top":
			return { x: 0, y: halfDown - bounds.cy };
		case "middle":
			return { x: 0, y: frame.height / 2 - bounds.cy };
		case "bottom":
			return { x: 0, y: frame.height - halfDown - bounds.cy };
	}
}

/** A turn between -180° and 180°. */
export function shortTurn(degrees: number): number {
	const turn = ((degrees % 360) + 360) % 360;
	return turn > 180 ? turn - 360 : turn;
}
