// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Transitions in which the clips turn in space: cubes, cards, doors, a flight through. */
import type { TransitionDefinition, TransitionFrame } from "./definitions";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const land = (t: number) => 1 - (1 - t) ** 3;
const sin = (degrees: number) => Math.sin((degrees * Math.PI) / 180);
const cos = (degrees: number) => Math.cos((degrees * Math.PI) / 180);

/** Away and back over the whole transition, there well before the end. */
const arc = (p: number, height: number) => height * Math.sin(Math.PI * smooth(clamp01(p)));
const HIDDEN: TransitionFrame = { opacity: 0 };
const REST: TransitionFrame = {};

type Way = { id: "left" | "right" | "up" | "down"; label: string; sign: 1 | -1; across: boolean };
/** Which way the pictures travel. */
const WAYS: Way[] = [
	{ id: "left", label: "left", sign: 1, across: true },
	{ id: "right", label: "right", sign: -1, across: true },
	{ id: "up", label: "up", sign: 1, across: false },
	{ id: "down", label: "down", sign: -1, across: false },
];

/** The side of a cube that has turned this far from the viewer. Inside out, one stands in the cube. */
function cubeSide(way: Way, degrees: number, inside: boolean, back: number): TransitionFrame {
	const turn = way.sign * degrees;
	const half = 0.5;
	const deep = inside ? -half * (1 - cos(turn)) : half * (1 - cos(turn));
	const lean = inside ? -turn : turn;
	return way.across
		? { dx: half * sin(turn), turnY: lean, away: deep + back, oneSided: true }
		: { dy: half * sin(turn), turnX: -lean, awayDown: deep, away: back, oneSided: true };
}

const out: TransitionDefinition[] = [];

for (const way of WAYS) {
	out.push({
		id: `space-cube-${way.id}`,
		name: `Cube ${way.label}`,
		group: "space",
		keywords: ["cube", "box", "3d", "turn", way.id],
		outgoing: (p) => cubeSide(way, -90 * smooth(p), false, arc(p, 0.22)),
		incoming: (p) => cubeSide(way, 90 * (1 - smooth(p)), false, arc(p, 0.22)),
	});
	out.push({
		id: `space-room-${way.id}`,
		name: `Room ${way.label}`,
		group: "space",
		keywords: ["room", "inside", "cube", "corner", "3d", way.id],
		outgoing: (p) => cubeSide(way, -90 * smooth(p), true, arc(p, 0.75)),
		incoming: (p) => cubeSide(way, 90 * (1 - smooth(p)), true, arc(p, 0.75)),
	});
	out.push({
		id: `space-card-${way.id}`,
		name: `Card ${way.label}`,
		group: "space",
		keywords: ["card", "flip", "3d", "turn", "back", way.id],
		outgoing: (p) => {
			const turn = 180 * smooth(p);
			if (turn >= 90) return HIDDEN;
			return { ...(way.across ? { turnY: -way.sign * turn } : { turnX: way.sign * turn }), away: arc(p, 0.45) };
		},
		incoming: (p) => {
			const turn = 180 * (1 - smooth(p));
			if (turn >= 90) return HIDDEN;
			return { ...(way.across ? { turnY: way.sign * turn } : { turnX: -way.sign * turn }), away: arc(p, 0.45) };
		},
	});
	out.push({
		id: `space-shelf-${way.id}`,
		name: `Shelf ${way.label}`,
		group: "space",
		keywords: ["shelf", "carousel", "cover flow", "album", "3d", way.id],
		outgoing: (p) => {
			const e = smooth(p);
			const move = -way.sign * e * 1.25;
			const turn = way.sign * Math.min(1, e * 2) * 48;
			return way.across ? { dx: move, turnY: -turn, away: Math.min(1, e * 2) * 0.55 } : { dy: move, turnX: turn, away: Math.min(1, e * 2) * 0.55 };
		},
		incoming: (p) => {
			const e = 1 - smooth(p);
			const move = way.sign * e * 1.25;
			const turn = way.sign * Math.min(1, e * 2) * 48;
			return way.across ? { dx: move, turnY: turn, away: Math.min(1, e * 2) * 0.55 } : { dy: move, turnX: -turn, away: Math.min(1, e * 2) * 0.55 };
		},
	});
	out.push({
		id: `space-door-${way.id}`,
		name: `Door ${way.label}`,
		group: "space",
		keywords: ["door", "swing", "hinge", "close", "3d", way.id],
		outgoing: () => REST,
		// It turns about the edge it hangs on, and falls shut.
		incoming: (p) => {
			const open = 90 * (1 - smooth(p));
			const half = 0.5;
			return way.across
				? { dx: way.sign * half * (1 - cos(open)), turnY: way.sign * open, away: -half * sin(open), opacity: clamp01(p * 8) }
				: { dy: way.sign * half * (1 - cos(open)), turnX: way.sign * -open, awayDown: -half * sin(open), opacity: clamp01(p * 8) };
		},
	});
}

out.push(
	{
		id: "space-fly-through",
		name: "Fly through",
		group: "space",
		keywords: ["fly", "through", "forward", "depth", "3d"],
		outgoing: (p) => ({ away: -1.1 * smooth(clamp01(p * 1.4)), opacity: 1 - clamp01((p - 0.35) * 3) }),
		incoming: (p) => ({ away: 3 * (1 - land(p)), opacity: clamp01(p * 3) }),
	},
	{
		id: "space-fly-back",
		name: "Fly back",
		group: "space",
		keywords: ["fly", "back", "away", "depth", "3d"],
		outgoing: (p) => ({ away: 4 * smooth(p), opacity: 1 - clamp01((p - 0.5) * 3) }),
		incoming: (p) => ({ away: -1.1 * (1 - land(p)), opacity: clamp01(p * 2.5) }),
	},
	{
		id: "space-tumble",
		name: "Tumble",
		group: "space",
		keywords: ["tumble", "fall", "spin", "3d", "roll"],
		outgoing: (p) => {
			const e = smooth(clamp01(p * 1.5));
			return { turnX: 170 * e, rotate: -35 * e, away: 1.6 * e, dy: 0.3 * e * e, opacity: 1 - clamp01((p - 0.42) * 6) };
		},
		incoming: (p) => {
			const e = 1 - land(clamp01((p - 0.32) / 0.68));
			return { turnX: -110 * e, rotate: 25 * e, away: 1.2 * e, opacity: clamp01((p - 0.34) * 6) };
		},
	},
	{
		id: "space-spin",
		name: "Spinning card",
		group: "space",
		keywords: ["spin", "card", "coin", "fast", "3d"],
		outgoing: (p) => (p >= 0.5 ? HIDDEN : { turnY: -450 * smooth(p), away: arc(p, 1.1) }),
		incoming: (p) => (p < 0.5 ? HIDDEN : { turnY: 450 * (1 - smooth(p)), away: arc(p, 1.1) }),
	},
);

export const SPACE_TRANSITIONS: TransitionDefinition[] = out;
