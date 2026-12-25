// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Cuts edges off a video or picture. What is left fits the frame like a picture of that shape. */

/** How much is cut from each side, as a share of the whole width or height. */
export interface ClipCrop {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

type Size = { width: number; height: number };

export const NO_CROP: ClipCrop = { left: 0, top: 0, right: 0, bottom: 0 };
/** At least this much of each direction stays. */
const LEAST = 0.05;

export function isCropped(crop: ClipCrop | undefined): crop is ClipCrop {
	return crop !== undefined && (crop.left > 0.001 || crop.top > 0.001 || crop.right > 0.001 || crop.bottom > 0.001);
}

/** The size of what is left, in whole pixels. */
export function croppedSize(size: Size, crop: ClipCrop | undefined): Size {
	if (!isCropped(crop)) return size;
	return {
		width: Math.max(1, Math.round(size.width * (1 - crop.left - crop.right))),
		height: Math.max(1, Math.round(size.height * (1 - crop.top - crop.bottom))),
	};
}

/** A place in the whole picture (0 to 1 each way), measured in what is left of it. */
export function insideCrop(point: { x: number; y: number }, crop: ClipCrop | undefined): { x: number; y: number } {
	if (!isCropped(crop)) return point;
	return {
		x: (point.x - crop.left) / (1 - crop.left - crop.right),
		y: (point.y - crop.top) / (1 - crop.top - crop.bottom),
	};
}

/** And back again. */
export function outsideCrop(point: { x: number; y: number }, crop: ClipCrop | undefined): { x: number; y: number } {
	if (!isCropped(crop)) return point;
	return {
		x: crop.left + point.x * (1 - crop.left - crop.right),
		y: crop.top + point.y * (1 - crop.top - crop.bottom),
	};
}

/** The largest part of this shape, in the middle of what is left now. */
export function cropToRatio(crop: ClipCrop, ratio: number, size: Size): ClipCrop {
	const shape = (ratio * size.height) / size.width;
	const centerX = (crop.left + 1 - crop.right) / 2;
	const centerY = (crop.top + 1 - crop.bottom) / 2;
	const width = Math.min(1, shape);
	const height = Math.min(1, 1 / shape);
	return placed(centerX - width / 2, centerY - height / 2, width, height);
}

/** A box moved back inside the picture. */
function placed(x: number, y: number, width: number, height: number): ClipCrop {
	const left = Math.min(Math.max(0, x), 1 - width);
	const top = Math.min(Math.max(0, y), 1 - height);
	return { left, top, right: Math.max(0, 1 - left - width), bottom: Math.max(0, 1 - top - height) };
}

/** Which sides a handle pulls: -1 left or top, 1 right or bottom, 0 neither. */
export interface CropHandle {
	x: -1 | 0 | 1;
	y: -1 | 0 | 1;
}

/** The crop after a handle (or the whole box, with neither side) was pulled this far, in shares of the picture. */
export function dragCrop({
	crop,
	handle,
	dx,
	dy,
	ratio,
	size,
}: {
	crop: ClipCrop;
	handle: CropHandle;
	dx: number;
	dy: number;
	/** The shape to keep, if any. */
	ratio: number | null;
	size: Size;
}): ClipCrop {
	const from = { x0: crop.left, y0: crop.top, x1: 1 - crop.right, y1: 1 - crop.bottom };
	if (handle.x === 0 && handle.y === 0) {
		return placed(from.x0 + dx, from.y0 + dy, from.x1 - from.x0, from.y1 - from.y0);
	}
	const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	const box = { ...from };
	if (handle.x < 0) box.x0 = clamp(from.x0 + dx, 0, from.x1 - LEAST);
	if (handle.x > 0) box.x1 = clamp(from.x1 + dx, from.x0 + LEAST, 1);
	if (handle.y < 0) box.y0 = clamp(from.y0 + dy, 0, from.y1 - LEAST);
	if (handle.y > 0) box.y1 = clamp(from.y1 + dy, from.y0 + LEAST, 1);
	if (ratio !== null) {
		const shape = (ratio * size.height) / size.width;
		// The side opposite the handle stays; a side handle grows both ways from the middle.
		const roomX = handle.x < 0 ? from.x1 : handle.x > 0 ? 1 - from.x0 : 2 * Math.min((from.x0 + from.x1) / 2, 1 - (from.x0 + from.x1) / 2);
		const roomY = handle.y < 0 ? from.y1 : handle.y > 0 ? 1 - from.y0 : 2 * Math.min((from.y0 + from.y1) / 2, 1 - (from.y0 + from.y1) / 2);
		const wanted = handle.x === 0 ? (box.y1 - box.y0) * shape : handle.y === 0 ? box.x1 - box.x0 : Math.max(box.x1 - box.x0, (box.y1 - box.y0) * shape);
		const width = clamp(wanted, Math.max(LEAST, LEAST * shape), Math.min(roomX, roomY * shape));
		const height = width / shape;
		if (handle.x < 0) box.x0 = from.x1 - width;
		else if (handle.x > 0) box.x1 = from.x0 + width;
		else [box.x0, box.x1] = [(from.x0 + from.x1 - width) / 2, (from.x0 + from.x1 + width) / 2];
		if (handle.y < 0) box.y0 = from.y1 - height;
		else if (handle.y > 0) box.y1 = from.y0 + height;
		else [box.y0, box.y1] = [(from.y0 + from.y1 - height) / 2, (from.y0 + from.y1 + height) / 2];
	}
	return { left: box.x0, top: box.y0, right: 1 - box.x1, bottom: 1 - box.y1 };
}
