// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The larger transition library: families built from the same pieces as the
 * basic set (movement, scale, rotation, blur, colour and masks), each in
 * several directions or sizes.
 */
import type { MaskCtx, TransitionDefinition, TransitionFrame } from "./definitions";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t * t;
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
				if (p >= 0.995) ctx.fillRect(0, 0, w, h);
				else if (p > 0.001) draw(ctx, w, h);
			},
		},
	};
}

type Dir = { id: string; name: string; ar: string; x: number; y: number };
const DIRS4: Dir[] = [
	{ id: "left", name: "left", ar: "يسار", x: -1, y: 0 },
	{ id: "right", name: "right", ar: "يمين", x: 1, y: 0 },
	{ id: "up", name: "up", ar: "أعلى", x: 0, y: -1 },
	{ id: "down", name: "down", ar: "أسفل", x: 0, y: 1 },
];
const DIRS8: Dir[] = [
	...DIRS4,
	{ id: "up-left", name: "up-left", ar: "أعلى يسار", x: -1, y: -1 },
	{ id: "up-right", name: "up-right", ar: "أعلى يمين", x: 1, y: -1 },
	{ id: "down-left", name: "down-left", ar: "أسفل يسار", x: -1, y: 1 },
	{ id: "down-right", name: "down-right", ar: "أسفل يمين", x: 1, y: 1 },
];

const out: TransitionDefinition[] = [];
const add = (def: TransitionDefinition) => out.push(def);

// ------------------------------------------------------------------ slide & push
for (const d of DIRS4) {
	add({
		id: `push-smooth-${d.id}`,
		name: `Smooth push ${d.name}`,
		group: "slide",
		keywords: ["push", "slide", "smooth", d.name, d.ar],
		outgoing: (p) => {
			const e = easeInOut(p);
			return { dx: d.x * e, dy: d.y * e };
		},
		incoming: (p) => {
			const e = easeInOut(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e) };
		},
	});
	add({
		id: `cover-${d.id}`,
		name: `Cover ${d.name}`,
		group: "slide",
		keywords: ["cover", "slide over", d.name, d.ar],
		outgoing: (p) => ({ opacity: 1 - 0.3 * easeInOut(p) }),
		incoming: (p) => {
			const e = easeOut(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e) };
		},
	});
	add({
		id: `uncover-${d.id}`,
		name: `Uncover ${d.name}`,
		group: "slide",
		keywords: ["uncover", "reveal", "slide out", d.name, d.ar],
		outgoing: (p) => {
			const e = easeIn(p);
			return { dx: d.x * e, dy: d.y * e };
		},
		// Drawn over the old clip, so it may show only where that one has left.
		incoming: (p) => ({
			scale: 1.08 - 0.08 * easeOut(p),
			...reveal(`uncover-${d.id}`, p, (ctx, w, h) => {
				const e = easeIn(p);
				if (d.x) ctx.fillRect(d.x < 0 ? w * (1 - e) : 0, 0, w * e, h);
				else ctx.fillRect(0, d.y < 0 ? h * (1 - e) : 0, w, h * e);
			}),
		}),
	});
	add({
		id: `blur-slide-${d.id}`,
		name: `Motion blur ${d.name}`,
		group: "slide",
		keywords: ["motion blur", "fast", "slide", d.name, d.ar],
		outgoing: (p) => {
			const e = easeIn(clamp01(p * 2));
			return { dx: d.x * e * 0.6, dy: d.y * e * 0.6, blurX: Math.abs(d.x) * 40 * e, blurY: Math.abs(d.y) * 40 * e, opacity: p < 0.5 ? 1 : 0 };
		},
		incoming: (p) => {
			const e = 1 - easeOut(clamp01(p * 2 - 1));
			return { dx: -d.x * e * 0.6, dy: -d.y * e * 0.6, blurX: Math.abs(d.x) * 40 * e, blurY: Math.abs(d.y) * 40 * e, opacity: p < 0.5 ? 0 : 1 };
		},
	});
}

// ------------------------------------------------------------------ wipes
for (const d of DIRS8) {
	add({
		id: `soft-wipe-${d.id}`,
		name: `Soft wipe ${d.name}`,
		group: "wipe",
		keywords: ["wipe", "soft", "feather", d.name, d.ar],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`soft-wipe-${d.id}`, p, (ctx, w, h) => {
				const len = Math.hypot(d.x * w, d.y * h);
				const ux = (d.x * w) / len;
				const uy = (d.y * h) / len;
				// Project the frame onto the wipe direction.
				const span = Math.abs(ux) * w + Math.abs(uy) * h;
				const feather = span * 0.25;
				const pos = -feather + (span + 2 * feather) * easeInOut(p);
				const cx = w / 2 - (ux * span) / 2;
				const cy = h / 2 - (uy * span) / 2;
				const g = ctx.createLinearGradient(cx + ux * (pos - feather), cy + uy * (pos - feather), cx + ux * (pos + feather), cy + uy * (pos + feather));
				g.addColorStop(0, "#fff");
				g.addColorStop(1, "rgba(255,255,255,0)");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, w, h);
			}),
	});
}
for (const d of DIRS4) {
	add({
		id: `hard-wipe-${d.id}`,
		name: `Hard wipe ${d.name}`,
		group: "wipe",
		keywords: ["wipe", "hard", d.name, d.ar],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`hard-wipe-${d.id}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				if (d.x > 0) ctx.fillRect(0, 0, w * e, h);
				else if (d.x < 0) ctx.fillRect(w * (1 - e), 0, w * e, h);
				else if (d.y > 0) ctx.fillRect(0, 0, w, h * e);
				else ctx.fillRect(0, h * (1 - e), w, h * e);
			}),
	});
}
for (const [count, vertical] of [[4, false], [8, false], [14, false], [4, true], [8, true], [14, true]] as const) {
	add({
		id: `blinds-${vertical ? "v" : "h"}-${count}`,
		name: `${vertical ? "Vertical" : "Horizontal"} blinds ×${count}`,
		group: "wipe",
		keywords: ["blinds", "venetian", "stripes", vertical ? "vertical" : "horizontal", "ستائر"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`blinds-${vertical}-${count}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				for (let i = 0; i < count; i++) {
					if (vertical) ctx.fillRect((i * w) / count, 0, (w / count) * e + 1, h);
					else ctx.fillRect(0, (i * h) / count, w, (h / count) * e + 1);
				}
			}),
	});
}
for (const [count, vertical] of [[6, false], [10, true]] as const) {
	add({
		id: `bars-${vertical ? "v" : "h"}`,
		name: `${vertical ? "Falling" : "Sliding"} bars`,
		group: "wipe",
		keywords: ["bars", "stagger", "strips", "slide"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`bars-${vertical}`, p, (ctx, w, h) => {
				for (let i = 0; i < count; i++) {
					const delay = hash(i + (vertical ? 50 : 0)) * 0.45;
					const e = easeOut(clamp01((p - delay) / 0.55));
					if (vertical) ctx.fillRect((i * w) / count, 0, w / count + 1, h * e);
					else ctx.fillRect(0, (i * h) / count, w * e, h / count + 1);
				}
			}),
	});
}
for (const [id, name, startAngle, dirSign] of [
	["clock-3", "Clock from 3 o'clock", 0, 1],
	["clock-6", "Clock from 6 o'clock", Math.PI / 2, 1],
	["clock-9", "Clock from 9 o'clock", Math.PI, 1],
	["clock-ccw", "Clock counter-clockwise", -Math.PI / 2, -1],
] as const) {
	add({
		id,
		name,
		group: "wipe",
		keywords: ["clock", "radial", "sweep", "ساعة"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(id, p, (ctx, w, h) => {
				const r = Math.hypot(w, h);
				ctx.beginPath();
				ctx.moveTo(w / 2, h / 2);
				ctx.arc(w / 2, h / 2, r, startAngle, startAngle + dirSign * Math.PI * 2 * easeInOut(p), dirSign < 0);
				ctx.closePath();
				ctx.fill();
			}),
	});
}
add({
	id: "clock-double",
	name: "Double clock",
	group: "wipe",
	keywords: ["clock", "radial", "double", "fan"],
	outgoing: () => NONE,
	incoming: (p) =>
		reveal("clock-double", p, (ctx, w, h) => {
			const r = Math.hypot(w, h);
			const a = Math.PI * easeInOut(p);
			for (const base of [-Math.PI / 2, Math.PI / 2]) {
				ctx.beginPath();
				ctx.moveTo(w / 2, h / 2);
				ctx.arc(w / 2, h / 2, r, base, base + a);
				ctx.closePath();
				ctx.fill();
			}
		}),
});

// ------------------------------------------------------------------ shapes
const CORNERS: Array<[string, string, number, number]> = [
	["top-left", "أعلى يسار", 0, 0], ["top-right", "أعلى يمين", 1, 0], ["bottom-left", "أسفل يسار", 0, 1], ["bottom-right", "أسفل يمين", 1, 1],
	["top", "أعلى", 0.5, 0], ["bottom", "أسفل", 0.5, 1], ["left", "يسار", 0, 0.5], ["right", "يمين", 1, 0.5],
];
for (const [id, ar, fx, fy] of CORNERS) {
	add({
		id: `circle-from-${id}`,
		name: `Circle from ${id.replace("-", " ")}`,
		group: "shape",
		keywords: ["circle", "iris", "round", id, ar],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`circle-from-${id}`, p, (ctx, w, h) => {
				const cx = fx * w;
				const cy = fy * h;
				const far = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy));
				ctx.beginPath();
				ctx.arc(cx, cy, far * easeInOut(p), 0, Math.PI * 2);
				ctx.fill();
			}),
	});
}

function polygon(ctx: MaskCtx, cx: number, cy: number, r: number, points: number, rotation = 0, inner = 1) {
	ctx.beginPath();
	const n = inner < 1 ? points * 2 : points;
	for (let i = 0; i < n; i++) {
		const rr = inner < 1 && i % 2 ? r * inner : r;
		const a = rotation + (i / n) * Math.PI * 2 - Math.PI / 2;
		if (i === 0) ctx.moveTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
		else ctx.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
	}
	ctx.closePath();
	ctx.fill();
}

const SHAPES: Array<{ id: string; name: string; ar: string; draw: (ctx: MaskCtx, w: number, h: number, e: number) => void }> = [
	{ id: "pentagon", name: "Pentagon", ar: "خماسي", draw: (c, w, h, e) => polygon(c, w / 2, h / 2, Math.hypot(w, h) * 0.75 * e, 5) },
	{ id: "octagon", name: "Octagon", ar: "ثماني", draw: (c, w, h, e) => polygon(c, w / 2, h / 2, Math.hypot(w, h) * 0.6 * e, 8, Math.PI / 8) },
	{ id: "spin-square", name: "Spinning square", ar: "مربع دوار", draw: (c, w, h, e) => polygon(c, w / 2, h / 2, Math.hypot(w, h) * 0.8 * e, 4, e * Math.PI) },
	{ id: "spin-triangle", name: "Spinning triangle", ar: "مثلث دوار", draw: (c, w, h, e) => polygon(c, w / 2, h / 2, Math.hypot(w, h) * 1.1 * e, 3, e * Math.PI * 1.5) },
	{ id: "star-8", name: "8-point star", ar: "نجمة ثمانية", draw: (c, w, h, e) => polygon(c, w / 2, h / 2, Math.hypot(w, h) * 1.2 * e, 8, e, 0.55) },
	{ id: "burst", name: "Burst", ar: "انفجار", draw: (c, w, h, e) => polygon(c, w / 2, h / 2, Math.hypot(w, h) * 1.3 * e, 16, e * 0.6, 0.6) },
	{
		id: "plus",
		name: "Wide plus",
		ar: "زائد",
		draw: (c, w, h, e) => {
			const s = Math.max(w, h) * e;
			c.fillRect(w / 2 - s * 0.35, h / 2 - s, s * 0.7, s * 2);
			c.fillRect(w / 2 - s, h / 2 - s * 0.35, s * 2, s * 0.7);
		},
	},
	{
		id: "ring",
		name: "Ring",
		ar: "حلقة",
		draw: (c, w, h, e) => {
			// What is left of the old clip is a ring that thins out: the new one
			// opens from the middle and from the edges until they meet.
			const far = Math.hypot(w, h) / 2;
			c.beginPath();
			c.arc(w / 2, h / 2, far * 0.6 * e, 0, Math.PI * 2);
			c.fill();
			c.beginPath();
			c.rect(0, 0, w, h);
			c.arc(w / 2, h / 2, far * (1 - 0.4 * e), 0, Math.PI * 2, true);
			c.fill();
		},
	},
	{
		id: "spiral",
		name: "Spiral",
		ar: "حلزون",
		draw: (c, w, h, e) => {
			const far = Math.hypot(w, h) * 0.6;
			c.beginPath();
			c.moveTo(w / 2, h / 2);
			for (let i = 0; i <= 200; i++) {
				const t = i / 200;
				const a = t * Math.PI * 6 * e;
				const r = far * t * Math.min(1, e * 1.3) * 1.4;
				c.lineTo(w / 2 + r * Math.cos(a), h / 2 + r * Math.sin(a));
			}
			c.closePath();
			c.fill();
			c.beginPath();
			c.arc(w / 2, h / 2, far * Math.max(0, e * 1.6 - 0.6), 0, Math.PI * 2);
			c.fill();
		},
	},
	{
		id: "cloud",
		name: "Cloud",
		ar: "غيمة",
		draw: (c, w, h, e) => {
			const base = Math.hypot(w, h) * 0.32 * e;
			for (let i = 0; i < 7; i++) {
				const a = (i / 7) * Math.PI * 2;
				c.beginPath();
				c.arc(w / 2 + Math.cos(a) * base * 0.9, h / 2 + Math.sin(a) * base * 0.6, base * (0.75 + 0.2 * hash(i)), 0, Math.PI * 2);
				c.fill();
			}
			c.beginPath();
			c.arc(w / 2, h / 2, base * 1.2, 0, Math.PI * 2);
			c.fill();
		},
	},
	{
		id: "arrow",
		name: "Arrow",
		ar: "سهم",
		draw: (c, w, h, e) => {
			// The head starts just off the left edge and leaves over the right one.
			const x = -h * 0.5 + (w + h * 0.5) * e;
			c.beginPath();
			c.moveTo(0, 0);
			c.lineTo(x, 0);
			c.lineTo(x + h * 0.5, h / 2);
			c.lineTo(x, h);
			c.lineTo(0, h);
			c.closePath();
			c.fill();
		},
	},
	{
		id: "split-cross",
		name: "Corners open",
		ar: "زوايا",
		draw: (c, w, h, e) => {
			const sx = (w / 2) * e;
			const sy = (h / 2) * e;
			c.fillRect(0, 0, w, sy);
			c.fillRect(0, h - sy, w, sy);
			c.fillRect(0, 0, sx, h);
			c.fillRect(w - sx, 0, sx, h);
		},
	},
];
for (const shape of SHAPES) {
	add({
		id: `shape-${shape.id}`,
		name: shape.name,
		group: "shape",
		keywords: [shape.id, "shape", "reveal", shape.ar],
		outgoing: () => NONE,
		incoming: (p) => reveal(`shape-${shape.id}`, p, (ctx, w, h) => shape.draw(ctx, w, h, easeInOut(p))),
	});
}
for (const [size, order] of [[6, "random"], [10, "random"], [6, "diagonal"], [10, "diagonal"]] as const) {
	add({
		id: `tiles-${order}-${size}`,
		name: `${order === "random" ? "Random" : "Diagonal"} tiles ×${size}`,
		group: "shape",
		keywords: ["tiles", "grid", "squares", "mosaic", order],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`tiles-${order}-${size}`, p, (ctx, w, h) => {
				const cols = size;
				const rows = Math.max(2, Math.round((size * h) / w));
				for (let y = 0; y < rows; y++) {
					for (let x = 0; x < cols; x++) {
						const delay = order === "random" ? hash(x * 31 + y * 7 + size) * 0.6 : ((x + y) / (cols + rows - 2)) * 0.6;
						const e = easeOut(clamp01((p - delay) / 0.4));
						if (e <= 0) continue;
						const tw = w / cols;
						const th = h / rows;
						const s = e;
						ctx.fillRect(x * tw + (tw * (1 - s)) / 2, y * th + (th * (1 - s)) / 2, tw * s + 1, th * s + 1);
					}
				}
			}),
	});
}

// ------------------------------------------------------------------ zoom & spin
for (const [angle, name] of [[90, "Quarter turn"], [180, "Half turn"], [360, "Full spin"], [-360, "Full spin back"]] as const) {
	add({
		id: `spin-${angle < 0 ? "back-" : ""}${Math.abs(angle)}`,
		name,
		group: "zoom",
		keywords: ["spin", "rotate", "turn", "دوران"],
		outgoing: (p) => {
			const e = easeIn(clamp01(p * 2));
			return { rotate: (angle / 2) * e, scale: 1 - 0.5 * e, opacity: p < 0.5 ? 1 : 0 };
		},
		incoming: (p) => {
			const e = 1 - easeOut(clamp01(p * 2 - 1));
			return { rotate: (-angle / 2) * e, scale: 1 - 0.5 * e, opacity: p < 0.5 ? 0 : 1 };
		},
	});
}
for (const d of DIRS8.slice(4)) {
	add({
		id: `zoom-corner-${d.id}`,
		name: `Zoom to ${d.name}`,
		group: "zoom",
		keywords: ["zoom", "corner", d.name, d.ar],
		outgoing: (p) => {
			const e = easeIn(clamp01(p * 2));
			return { scale: 1 + 1.5 * e, dx: -d.x * 0.6 * e, dy: -d.y * 0.6 * e, opacity: p < 0.5 ? 1 : 0, blurX: 20 * e, blurY: 20 * e };
		},
		incoming: (p) => {
			const e = 1 - easeOut(clamp01(p * 2 - 1));
			return { scale: 1 + 0.6 * e, dx: d.x * 0.3 * e, dy: d.y * 0.3 * e, opacity: p < 0.5 ? 0 : 1, blurX: 20 * e, blurY: 20 * e };
		},
	});
}
add({
	id: "zoom-through",
	name: "Zoom through",
	group: "zoom",
	keywords: ["zoom", "through", "tunnel", "fast"],
	outgoing: (p) => ({ scale: 1 + 3 * easeIn(p), opacity: 1 - clamp01((p - 0.5) * 2) }),
	incoming: (p) => ({ scale: 0.4 + 0.6 * easeOut(p), opacity: clamp01(p * 2) }),
});
add({
	id: "stretch-v",
	name: "Vertical stretch",
	group: "zoom",
	keywords: ["stretch", "squash", "vertical"],
	outgoing: (p) => {
		const e = easeIn(clamp01(p * 2));
		return { scaleY: 1 + 2 * e, scaleX: 1 - 0.5 * e, opacity: p < 0.5 ? 1 : 0 };
	},
	incoming: (p) => {
		const e = 1 - easeOut(clamp01(p * 2 - 1));
		return { scaleY: 1 + 2 * e, scaleX: 1 - 0.5 * e, opacity: p < 0.5 ? 0 : 1 };
	},
});

// ------------------------------------------------------------------ colour dips
for (const [id, name, color] of [
	["dip-red", "Dip to red", "#e5262f"], ["dip-blue", "Dip to blue", "#1e3a8a"], ["dip-purple", "Dip to purple", "#5b21b6"],
	["dip-yellow", "Dip to yellow", "#fbbf24"], ["dip-pink", "Dip to pink", "#ff4fa3"], ["dip-teal", "Dip to teal", "#0f766e"],
] as const) {
	add({
		id,
		name,
		group: "basic",
		keywords: ["dip", "colour", "color", "fade", name.split(" ").pop() ?? ""],
		outgoing: (p) => ({ overlay: { color, opacity: clamp01(p * 2) }, opacity: p < 0.5 ? 1 : 0 }),
		incoming: (p) => ({ overlay: { color, opacity: clamp01(2 - p * 2) }, opacity: p < 0.5 ? 0 : 1 }),
	});
}
add({
	id: "blur-dissolve",
	name: "Blur dissolve",
	group: "basic",
	keywords: ["blur", "dissolve", "soft", "dream"],
	outgoing: (p) => ({ blurX: 30 * easeInOut(p), blurY: 30 * easeInOut(p), opacity: 1 - easeInOut(p) }),
	incoming: (p) => ({ blurX: 30 * (1 - easeInOut(p)), blurY: 30 * (1 - easeInOut(p)), opacity: easeInOut(p) }),
});
add({
	id: "flash-black",
	name: "Black flash",
	group: "basic",
	keywords: ["flash", "black", "blink", "quick"],
	outgoing: (p) => ({ overlay: { color: "#000", opacity: clamp01((p - 0.3) * 5) }, opacity: p < 0.5 ? 1 : 0 }),
	incoming: (p) => ({ overlay: { color: "#000", opacity: (1 - clamp01(p * 2 - 1)) ** 2 }, opacity: p < 0.5 ? 0 : 1 }),
});

export const MORE_TRANSITIONS: TransitionDefinition[] = out;
