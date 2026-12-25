// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The space the layers stand in. The origin is the middle of the frame, x goes
 * right, y down and z away from the viewer, all in pixels of the frame. The
 * viewer stands `focalLength` in front of the frame, so a layer at depth 0
 * that is not turned looks exactly as it does without any of this.
 */
import type { Transform } from "@/rendering";

export type FrameSize = { width: number; height: number };

/** Rows of a 3D transform: [xx xy xz x, yx yy yz y, zx zy zz z]. */
export type Placement = readonly number[];

/** Row by row; takes a point to a point with a third number to divide by. */
export type Homography = readonly number[];

export const UNMOVED: Placement = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** How far away the viewer stands: near enough for depth to show, far enough not to bulge. */
export function focalLength({ width, height }: FrameSize): number {
	return Math.max(width, height) * 1.4;
}

export function multiply(a: Placement, b: Placement): Placement {
	const out = new Array<number>(12);
	for (let row = 0; row < 3; row++) {
		const at = row * 4;
		for (let column = 0; column < 4; column++) {
			out[at + column] =
				a[at] * b[column] + a[at + 1] * b[4 + column] + a[at + 2] * b[8 + column] + (column === 3 ? a[at + 3] : 0);
		}
	}
	return out;
}

/** The way back; null for something squeezed to nothing. */
export function invert(m: Placement): Placement | null {
	const [a, b, c, x, d, e, f, y, g, h, i, z] = m;
	const A = e * i - f * h;
	const B = f * g - d * i;
	const C = d * h - e * g;
	const size = a * A + b * B + c * C;
	if (!Number.isFinite(size) || Math.abs(size) < 1e-12) return null;
	const k = 1 / size;
	const r = [
		A * k, (c * h - b * i) * k, (b * f - c * e) * k,
		B * k, (a * i - c * g) * k, (c * d - a * f) * k,
		C * k, (b * g - a * h) * k, (a * e - b * d) * k,
	];
	return [
		r[0], r[1], r[2], -(r[0] * x + r[1] * y + r[2] * z),
		r[3], r[4], r[5], -(r[3] * x + r[4] * y + r[5] * z),
		r[6], r[7], r[8], -(r[6] * x + r[7] * y + r[8] * z),
	];
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Turned to the side, then up, then in the plane of the frame. A layer turned
 * to the right has its right edge farther away; turned up, its top edge.
 */
function turned({ rotate, turnX = 0, turnY = 0 }: Pick<Transform, "rotate" | "turnX" | "turnY">): Placement {
	const [cz, sz] = [Math.cos(radians(rotate)), Math.sin(radians(rotate))];
	const inPlane: Placement = [cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0];
	if (!turnX && !turnY) return inPlane;
	const [cy, sy] = [Math.cos(radians(turnY)), Math.sin(radians(turnY))];
	const [cx, sx] = [Math.cos(radians(turnX)), Math.sin(radians(turnX))];
	return multiply(inPlane, multiply([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0], [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0]));
}

/** Where a layer's transform puts it. */
export function placementOf(transform: Transform): Placement {
	const m = turned(transform);
	const { scaleX, scaleY } = transform;
	return [
		m[0] * scaleX, m[1] * scaleY, m[2], transform.position.x,
		m[4] * scaleX, m[5] * scaleY, m[6], transform.position.y,
		m[8] * scaleX, m[9] * scaleY, m[10], transform.depth ?? 0,
	];
}

/** A camera at one moment. It circles the point it looks at, `x`, `y` on the frame. */
export interface CameraPose {
	x: number;
	y: number;
	/** Steps towards the picture (above zero) or back. */
	dolly: number;
	zoom: number;
	roll: number;
	turnX: number;
	turnY: number;
	/** Depth that is sharp, and how soft the rest gets (0: all is sharp). */
	focus: number;
	blur: number;
}

/** What the camera sees of the space: everything moved as if the camera stood still. */
export function viewOf(camera: CameraPose): Placement {
	const back = invert(turned({ rotate: camera.roll, turnX: camera.turnX, turnY: camera.turnY })) ?? UNMOVED;
	const seen = multiply(back, [1, 0, 0, -camera.x, 0, 1, 0, -camera.y, 0, 0, 1, 0]);
	return [...seen.slice(0, 11), seen[11] - camera.dolly];
}

/** From a layer's own plane (pixels from its middle, unscaled) to the frame. */
export function onScreen({
	placement,
	frame,
	zoom = 1,
}: {
	placement: Placement;
	frame: FrameSize;
	zoom?: number;
}): Homography {
	const f = focalLength(frame);
	const [cx, cy] = [frame.width / 2, frame.height / 2];
	const m = placement;
	const column = (i: number, one: number) => {
		// Divided by the focal length, so the third number is 1 on the frame itself.
		const away = m[8 + i] / f + one;
		return [zoom * m[i] + cx * away, zoom * m[4 + i] + cy * away, away];
	};
	const u = column(0, 0);
	const v = column(1, 0);
	const o = column(3, 1);
	return [u[0], v[0], o[0], u[1], v[1], o[1], u[2], v[2], o[2]];
}

/** The same plane, measured from another point of it. */
export function measuredFrom(h: Homography, x: number, y: number): Homography {
	return [
		h[0], h[1], h[0] * x + h[1] * y + h[2],
		h[3], h[4], h[3] * x + h[4] * y + h[5],
		h[6], h[7], h[6] * x + h[7] * y + h[8],
	];
}

export function invertHomography(h: Homography): Homography | null {
	const [a, b, c, d, e, f, g, i, k] = h;
	const A = e * k - f * i;
	const B = f * g - d * k;
	const C = d * i - e * g;
	const size = a * A + b * B + c * C;
	if (!Number.isFinite(size) || Math.abs(size) < 1e-9) return null;
	const s = 1 / size;
	return [
		A * s, (c * i - b * k) * s, (b * f - c * e) * s,
		B * s, (a * k - c * g) * s, (c * d - a * f) * s,
		C * s, (b * g - a * i) * s, (a * e - b * d) * s,
	];
}

/** Where a point of the layer lands, and how far away it is (1: on the frame); null behind the viewer. */
export function project(h: Homography, x: number, y: number): { x: number; y: number; away: number } | null {
	const away = h[6] * x + h[7] * y + h[8];
	if (away < NEAREST) return null;
	return { x: (h[0] * x + h[1] * y + h[2]) / away, y: (h[3] * x + h[4] * y + h[5]) / away, away };
}

/** A position moved so that the layer moves this far on the frame. */
export function movedOver(ground: Homography | null, position: { x: number; y: number }, move: { x: number; y: number }): { x: number; y: number } {
	const plain = { x: position.x + move.x, y: position.y + move.y };
	if (!ground) return plain;
	const from = project(ground, position.x, position.y);
	const back = invertHomography(ground);
	const to = from && back ? project(back, from.x + move.x, from.y + move.y) : null;
	return to ? { x: to.x, y: to.y } : plain;
}

/** Nothing closer to the eye than this share of the way to the frame is drawn. */
export const NEAREST = 0.02;

/** How the frame moves when a point of the layer does, around this point: [dx/dx, dx/dy, dy/dx, dy/dy]. */
export function slopeAt(h: Homography, x: number, y: number): [number, number, number, number] | null {
	const at = project(h, x, y);
	if (!at) return null;
	return [
		(h[0] - at.x * h[6]) / at.away,
		(h[1] - at.x * h[7]) / at.away,
		(h[3] - at.y * h[6]) / at.away,
		(h[4] - at.y * h[7]) / at.away,
	];
}

/** Whether the viewer sees the layer from behind. Mirrored layers show their front mirrored. */
export function isSeenFromBehind(h: Homography, isMirrored: boolean): boolean {
	const slope = slopeAt(h, 0, 0);
	return slope !== null && slope[0] * slope[3] - slope[1] * slope[2] < 0 !== isMirrored;
}

/**
 * The plain transform that looks the same from the front, or null when the
 * layer is turned away or sheared, so its corners need placing one by one.
 */
export function flatTransform(h: Homography, frame: FrameSize): Transform | null {
	const away = h[8];
	if (away < NEAREST) return null;
	const reach = Math.max(frame.width, frame.height);
	if ((Math.abs(h[6]) + Math.abs(h[7])) * reach > 1e-4 * away) return null;
	const [xx, xy, x, yx, yy, y] = h.slice(0, 6).map((value) => value / away);
	const scaleX = Math.hypot(xx, yx);
	const scaleY = Math.hypot(xy, yy);
	if (scaleX < 1e-9 || scaleY < 1e-9) return null;
	if (Math.abs(xx * xy + yx * yy) > 1e-4 * scaleX * scaleY) return null;
	const mirrored = xx * yy - xy * yx < 0;
	return {
		scaleX,
		scaleY: mirrored ? -scaleY : scaleY,
		position: { x: x - frame.width / 2, y: y - frame.height / 2 },
		rotate: (Math.atan2(yx, xx) * 180) / Math.PI,
	};
}
