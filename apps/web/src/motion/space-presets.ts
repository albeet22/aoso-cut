// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Animations in which a clip turns in space. */
import type { TransitionFrame } from "@/transitions/definitions";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const land = (t: number) => 1 - (1 - t) ** 3;
const landSoftly = (t: number) => 1 - (1 - t) ** 4;
const spring = (t: number, s: number) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
const wave = (t: number, speed: number, shift = 0) => Math.sin((t * speed + shift) * Math.PI * 2);

export const SPACE_ENTERS: Array<{ id: string; name: string; keywords: string[]; at: (p: number) => TransitionFrame }> = [
	{
		id: "3d-flip",
		name: "3D flip",
		keywords: ["3d", "flip", "card", "turn"],
		at: (p) => ({ turnY: -100 * (1 - spring(p, 1.4)), opacity: clamp01(p * 5) }),
	},
	{
		id: "3d-flip-up",
		name: "3D flip up",
		keywords: ["3d", "flip", "up", "board"],
		at: (p) => ({ turnX: 100 * (1 - spring(p, 1.4)), opacity: clamp01(p * 5) }),
	},
	{
		id: "3d-stand-up",
		name: "Stand up",
		keywords: ["3d", "rise", "floor", "crawl"],
		at: (p) => ({ turnX: 78 * (1 - landSoftly(p)), dy: 0.18 * (1 - landSoftly(p)), away: 0.5 * (1 - landSoftly(p)), opacity: clamp01(p * 3) }),
	},
	{
		id: "3d-fly",
		name: "Fly in",
		keywords: ["3d", "far", "space", "depth"],
		at: (p) => ({ away: 5 * (1 - landSoftly(p)), rotate: 25 * (1 - land(p)), opacity: clamp01(p * 3) }),
	},
	{
		id: "3d-land",
		name: "Fly past",
		keywords: ["3d", "near", "viewer", "impact", "depth"],
		at: (p) => ({ away: -1.15 * (1 - land(p)), opacity: clamp01(p * 2.2) }),
	},
	{
		id: "3d-spin",
		name: "3D spin",
		keywords: ["3d", "spin", "coin", "turn"],
		at: (p) => ({ turnY: -540 * (1 - landSoftly(p)), away: 1.2 * (1 - land(p)), opacity: clamp01(p * 4) }),
	},
	{
		id: "3d-tumble",
		name: "Tumble",
		keywords: ["3d", "tumble", "fall", "roll"],
		at: (p) => {
			const left = 1 - land(p);
			return { turnX: -200 * left, turnY: 70 * left, rotate: 40 * left, dy: -0.4 * left, away: 0.8 * left, opacity: clamp01(p * 4) };
		},
	},
	{
		id: "3d-swing",
		name: "3D swing",
		keywords: ["3d", "swing", "sign", "settle"],
		at: (p) => ({ turnY: 75 * (1 - p) ** 1.6 * Math.cos(p * Math.PI * 4), opacity: clamp01(p * 5) }),
	},
	{
		id: "3d-side",
		name: "From the side",
		keywords: ["3d", "side", "shelf", "slide"],
		at: (p) => ({ dx: 0.6 * (1 - landSoftly(p)), turnY: 65 * (1 - land(p)), away: 0.6 * (1 - land(p)), opacity: clamp01(p * 3) }),
	},
];

export const SPACE_LOOPS: Array<{ id: string; name: string; keywords: string[]; at: (t: number, speed: number) => TransitionFrame }> = [
	{ id: "3d-sway", name: "3D sway", keywords: ["3d", "sway", "side", "gentle"], at: (t, s) => ({ turnY: 16 * wave(t, s * 0.35) }) },
	{ id: "3d-nod", name: "3D nod", keywords: ["3d", "nod", "up down"], at: (t, s) => ({ turnX: 14 * wave(t, s * 0.4) }) },
	{
		id: "3d-hover",
		name: "3D hover",
		keywords: ["3d", "hover", "orbit", "float", "circle"],
		at: (t, s) => ({ turnY: 11 * wave(t, s * 0.3), turnX: 9 * wave(t, s * 0.3, 0.25), dy: 0.008 * wave(t, s * 0.6) }),
	},
	{ id: "3d-turntable", name: "Turntable", keywords: ["3d", "spin", "turn", "coin", "round"], at: (t, s) => ({ turnY: (t * s * 120) % 360 }) },
	{ id: "3d-roll", name: "3D roll", keywords: ["3d", "roll", "wheel", "forward"], at: (t, s) => ({ turnX: -(t * s * 120) % 360 }) },
	{ id: "3d-approach", name: "Near and far", keywords: ["3d", "depth", "breathe", "zoom"], at: (t, s) => ({ away: 0.14 * wave(t, s * 0.4) }) },
];
