// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * More shape transitions: the next clip is revealed through a growing shape
 * (ink blot, flower, hearts, shutter, tiles…). Original designs.
 */
import type { MaskCtx, TransitionDefinition, TransitionFrame } from "./definitions";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const NONE: TransitionFrame = {};

function hash(n: number): number {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
}

function reveal(name: string, p: number, draw: (ctx: MaskCtx, w: number, h: number) => void): TransitionFrame {
	return {
		mask: {
			key: `${name}:${r4(p)}`,
			draw: (ctx, w, h) => {
				ctx.fillStyle = "#fff";
				// The last frame always shows the whole next clip.
				if (p >= 0.995) ctx.fillRect(0, 0, w, h);
				else draw(ctx, w, h);
			},
		},
	};
}

/** Closed shape around the centre with radius r(angle). */
function polar(ctx: MaskCtx, cx: number, cy: number, radius: (a: number) => number, steps = 120) {
	ctx.beginPath();
	for (let i = 0; i <= steps; i++) {
		const a = (i / steps) * Math.PI * 2;
		const r = Math.max(0, radius(a));
		const x = cx + Math.cos(a) * r;
		const y = cy + Math.sin(a) * r;
		if (i === 0) ctx.moveTo(x, y);
		else ctx.lineTo(x, y);
	}
	ctx.closePath();
	ctx.fill();
}

function heartPath(ctx: MaskCtx, cx: number, cy: number, size: number) {
	ctx.beginPath();
	ctx.moveTo(cx, cy + size * 0.35);
	ctx.bezierCurveTo(cx + size * 0.9, cy - size * 0.25, cx + size * 0.45, cy - size * 0.95, cx, cy - size * 0.45);
	ctx.bezierCurveTo(cx - size * 0.45, cy - size * 0.95, cx - size * 0.9, cy - size * 0.25, cx, cy + size * 0.35);
	ctx.closePath();
	ctx.fill();
}

export const SHAPE_TRANSITIONS: TransitionDefinition[] = [
	{
		id: "ink",
		name: "Ink spread",
		group: "shape",
		keywords: ["ink", "blot", "paint", "organic", "spread", "حبر"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("ink", p, (ctx, w, h) => {
				const e = easeInOut(p);
				const reach = Math.hypot(w, h) * 0.78 * e;
				polar(ctx, w * 0.5, h * 0.55, (a) =>
					reach * (1 + 0.18 * Math.sin(a * 3 + 1.3) + 0.12 * Math.sin(a * 7 + 0.4) + 0.07 * Math.sin(a * 13 + 2.2) * (1 - e)),
				);
			}),
	},
	{
		id: "flower",
		name: "Flower",
		group: "shape",
		keywords: ["flower", "petal", "bloom", "spring", "زهرة"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("flower", p, (ctx, w, h) => {
				const e = easeInOut(p);
				const reach = Math.hypot(w, h) * 1.05 * e;
				const turn = (1 - e) * 1.2;
				polar(ctx, w / 2, h / 2, (a) => reach * (0.55 + 0.45 * Math.abs(Math.cos((a + turn) * 3))));
			}),
	},
	{
		id: "hearts-burst",
		name: "Hearts burst",
		group: "shape",
		keywords: ["hearts", "love", "romantic", "burst", "wedding", "قلوب"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("hearts-burst", p, (ctx, w, h) => {
				const cols = 5;
				const rows = 3;
				for (let r = 0; r < rows; r++) {
					for (let c = 0; c < cols; c++) {
						const i = r * cols + c;
						const delay = hash(i + 3) * 0.45;
						const e = easeOut(clamp01((p - delay) / 0.55));
						if (e <= 0) continue;
						const cx = ((c + 0.5 + (hash(i) - 0.5) * 0.6) / cols) * w;
						const cy = ((r + 0.5 + (hash(i + 9) - 0.5) * 0.6) / rows) * h;
						heartPath(ctx, cx, cy, (w / cols) * 2.6 * e);
					}
				}
			}),
	},
	{
		id: "pinwheel",
		name: "Pinwheel",
		group: "shape",
		keywords: ["pinwheel", "fan", "spin", "sectors", "مروحة"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("pinwheel", p, (ctx, w, h) => {
				const e = easeInOut(p);
				const R = Math.hypot(w, h);
				for (let k = 0; k < 4; k++) {
					const start = (k * Math.PI) / 2 - Math.PI / 2;
					ctx.beginPath();
					ctx.moveTo(w / 2, h / 2);
					ctx.arc(w / 2, h / 2, R, start, start + (e * Math.PI) / 2 + 0.001);
					ctx.closePath();
					ctx.fill();
				}
			}),
	},
	{
		id: "plus",
		name: "Plus",
		group: "shape",
		keywords: ["plus", "cross", "add", "زائد"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("plus", p, (ctx, w, h) => {
				const e = easeInOut(p);
				const arm = Math.max(w, h) * e;
				const thick = Math.max(w, h) * (0.12 + 0.9 * e * e);
				ctx.fillRect(w / 2 - arm, h / 2 - thick / 2, arm * 2, thick);
				ctx.fillRect(w / 2 - thick / 2, h / 2 - arm, thick, arm * 2);
			}),
	},
	{
		id: "shutter",
		name: "Camera shutter",
		group: "shape",
		keywords: ["shutter", "aperture", "camera", "lens", "hexagon", "عدسة"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("shutter", p, (ctx, w, h) => {
				const e = easeInOut(p);
				const R = (Math.hypot(w, h) / 2) * 1.2 * e;
				const twist = (1 - e) * (Math.PI / 2);
				ctx.beginPath();
				for (let k = 0; k <= 6; k++) {
					const a = (k / 6) * Math.PI * 2 + twist;
					const x = w / 2 + Math.cos(a) * R;
					const y = h / 2 + Math.sin(a) * R;
					if (k === 0) ctx.moveTo(x, y);
					else ctx.lineTo(x, y);
				}
				ctx.closePath();
				ctx.fill();
			}),
	},
	{
		id: "wave-wipe",
		name: "Wave wipe",
		group: "shape",
		keywords: ["wave", "water", "wipe", "liquid", "موجة"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("wave-wipe", p, (ctx, w, h) => {
				const e = easeInOut(p);
				const amp = w * 0.06;
				const edge = e * (w + amp * 2) - amp;
				ctx.beginPath();
				ctx.moveTo(0, 0);
				for (let i = 0; i <= 40; i++) {
					const y = (i / 40) * h;
					ctx.lineTo(edge + amp * Math.sin((i / 40) * Math.PI * 4 + e * 8), y);
				}
				ctx.lineTo(0, h);
				ctx.closePath();
				ctx.fill();
			}),
	},
	{
		id: "tiles",
		name: "Tiles",
		group: "shape",
		keywords: ["tiles", "mosaic", "pixels", "squares", "random", "مربعات"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("tiles", p, (ctx, w, h) => {
				const cols = 12;
				const size = w / cols;
				const rows = Math.ceil(h / size);
				for (let r = 0; r < rows; r++) {
					for (let c = 0; c < cols; c++) {
						const delay = hash(r * 31 + c) * 0.7;
						const e = easeOut(clamp01((p - delay) / 0.3));
						if (e <= 0) continue;
						const s = size * e;
						ctx.fillRect(c * size + (size - s) / 2, r * size + (size - s) / 2, s + 0.5, s + 0.5);
					}
				}
			}),
	},
	{
		id: "chevron",
		name: "Arrow wipe",
		group: "shape",
		keywords: ["arrow", "chevron", "wipe", "direction", "سهم"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal("chevron", p, (ctx, w, h) => {
				const e = easeInOut(p);
				const tip = h * 0.5;
				const front = e * (w + tip) ;
				ctx.beginPath();
				ctx.moveTo(0, 0);
				ctx.lineTo(front - tip, 0);
				ctx.lineTo(front, h / 2);
				ctx.lineTo(front - tip, h);
				ctx.lineTo(0, h);
				ctx.closePath();
				ctx.fill();
			}),
	},
];
