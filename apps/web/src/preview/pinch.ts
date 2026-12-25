// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
type Point = { x: number; y: number };
export type Fingers = readonly [Point, Point];

/** A turn smaller than this is a hand that is not quite steady. */
const STEADY_DEGREES = 7;
/** Near an upright or sideways angle the clip settles on it. */
const UPRIGHT_DEGREES = 3;

const middle = ([a, b]: Fingers): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const spread = ([a, b]: Fingers): number => Math.hypot(b.x - a.x, b.y - a.y);
const angle = ([a, b]: Fingers): number => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

export interface Pinched {
	/** Times its size. */
	scale: number;
	rotate: number;
	/** How far its middle went. */
	move: Point;
}

/** What two fingers did to a clip whose middle was at `center` and that was turned by `rotate`. */
export function pinch({
	from,
	to,
	center,
	rotate,
}: {
	from: Fingers;
	to: Fingers;
	center: Point;
	rotate: number;
}): Pinched {
	const scale = Math.max(0.02, spread(to) / Math.max(1, spread(from)));
	let turn = angle(to) - angle(from);
	if (turn > 180) turn -= 360;
	if (turn < -180) turn += 360;
	// Starts turning from where it is, without a jump.
	turn = Math.abs(turn) <= STEADY_DEGREES ? 0 : turn - Math.sign(turn) * STEADY_DEGREES;
	let rotated = rotate + turn;
	const upright = Math.round(rotated / 90) * 90;
	if (turn !== 0 && Math.abs(rotated - upright) < UPRIGHT_DEGREES) rotated = upright;

	// The spot between the fingers stays between them.
	const a = middle(from);
	const b = middle(to);
	const radians = ((rotated - rotate) * Math.PI) / 180;
	const [x, y] = [(center.x - a.x) * scale, (center.y - a.y) * scale];
	return {
		scale,
		rotate: rotated,
		move: {
			x: b.x + x * Math.cos(radians) - y * Math.sin(radians) - center.x,
			y: b.y + x * Math.sin(radians) + y * Math.cos(radians) - center.y,
		},
	};
}
