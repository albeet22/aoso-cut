// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { Transform } from "@/rendering";
import { lensOf } from "./camera";
import { looksFor, MOMENTS, type StageLayer } from "./engine";
import { flatTransform, type FrameSize, type Homography, measuredFrom, multiply, type Placement, placementOf, project } from "./matrix";
import { type Rig, seenThrough, type View, viewAt } from "./rig";

/** How a layer that cannot be placed flat gets onto the frame. */
export type Flight = Pick<StageLayer, "flight" | "looks" | "focus" | "card">;

export type Placed =
	/** Flat after all: placed by this transform. */
	| { transform: Transform; flight?: undefined }
	| { transform?: undefined; flight: Flight }
	/** Behind the viewer. */
	| null;

/**
 * Where a layer lands once whatever carries it, the camera, its own turn in
 * space and its motion blur have had their say. Undefined when none of them
 * has any, which is most layers.
 */
export function placeLayer({
	rig,
	own,
	transformAt,
	motionBlur,
	time,
	frameTicks,
	frame,
	plane,
	middle,
	always = false,
	cardAt,
}: {
	rig: Rig | undefined;
	/** The layer's own transform now, and at another moment (null outside its time). */
	own: Transform;
	transformAt: (time: number) => Transform | null;
	/** How long the shutter stays open, in frames. */
	motionBlur: number;
	time: number;
	frameTicks: number;
	frame: FrameSize;
	/** The layer's size before its transform. */
	plane: FrameSize;
	/** Where the middle of the plane is, for a layer that turns around another point. */
	middle?: { x: number; y: number };
	/** Wanted as a flight even if it could be placed flat. */
	always?: boolean;
	/**
	 * Moves the whole frame as if it were a card, with only what the layer
	 * shows of itself on it: a side of a cube is as large as the frame.
	 */
	cardAt?: (time: number) => Placement;
}): Placed | undefined {
	if (!always && !cardAt && !rig && !own.turnX && !own.turnY && !own.depth && motionBlur <= 0) return undefined;
	const viewFor = (moment: number): View => {
		const view = viewAt(rig, moment, frame);
		return cardAt ? { ...view, before: multiply(view.before, cardAt(moment)) } : view;
	};
	const view = viewFor(time);
	const card = cardAt && cardOf(own, frame);
	const fromOrigin = seenThrough(view, own, frame);
	const fromMiddle = (h: Homography) => (middle ? measuredFrom(h, middle.x, middle.y) : h);
	const now = fromMiddle(fromOrigin);
	const at = (moment: number) => fromMiddle(seenThrough(viewFor(moment), transformAt(moment) ?? own, frame));
	const focus = view.pose ? lensOf(view.pose, frame) : undefined;

	if (motionBlur > 0) {
		const open = motionBlur * frameTicks;
		const first = at(time - open / 2);
		const last = at(time + open / 2);
		// A shake can end where it began, so the middle counts too.
		const looks = Math.max(looksFor(first, last, plane), looksFor(first, now, plane), looksFor(now, last, plane));
		if (looks > 1) {
			const flight = Array.from({ length: MOMENTS }, (_, i) => {
				const part = i / (MOMENTS - 1);
				if (part === 0) return first;
				if (part === 1) return last;
				return part === 0.5 ? now : at(time + (part - 0.5) * open);
			});
			return { flight: { flight, looks, focus, card } };
		}
	}

	const corners = [-0.5, 0.5].flatMap((x) => [-0.5, 0.5].map((y) => project(now, x * plane.width, y * plane.height)));
	if (corners.every((corner) => corner === null)) return null;
	const transform = flatTransform(fromOrigin, frame);
	const isSharp = !focus || Math.abs(1 / now[8] - focus.sharp) * focus.blur < 0.4;
	if (transform && isSharp && !always && !card) return { transform };
	return { flight: { flight: [now], looks: 1, focus, card } };
}

/** How a flat layer lies on a card as large as the frame; a layer turned on its own is not cut to it. */
function cardOf({ turnX, turnY, depth, ...flat }: Transform, frame: FrameSize): StageLayer["card"] {
	if (turnX || turnY || depth) return undefined;
	const m = placementOf(flat);
	return { size: frame, onCard: [m[0], m[1], m[3], m[4], m[5], m[7], 0, 0, 1] };
}
