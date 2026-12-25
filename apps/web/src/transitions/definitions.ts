// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Transition library.
 *
 * A transition sits on the cut between two clips on the same track. While it
 * runs, both clips are drawn: the outgoing clip (holding its last frame once
 * it ends) and the incoming clip on top (holding its first frame before it
 * starts). Each definition describes, for a progress value p in [0, 1], how
 * each of the two clips is modified.
 */

import { SPACE_TRANSITIONS } from "./space-definitions";
import { MORE_TRANSITIONS } from "./more-definitions";
import { EXTRA_TRANSITIONS } from "./extra-definitions";
import { SHAPE_TRANSITIONS } from "./shape-definitions";

export type MaskCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface TransitionFrame {
	/** Offset as a fraction of the canvas width / height. */
	dx?: number;
	dy?: number;
	/** Scale multipliers. `scale` applies to both axes. */
	scale?: number;
	scaleX?: number;
	scaleY?: number;
	/** Extra rotation in degrees. */
	rotate?: number;
	/** Turned in space, in degrees: up (above zero) or down, and to the side. */
	turnX?: number;
	turnY?: number;
	/** How far behind the frame it is (in front below zero), in widths and in heights of the frame. */
	away?: number;
	awayDown?: number;
	/** Not drawn while its back is towards the viewer, like a side of a box. */
	oneSided?: boolean;
	/** Opacity multiplier. */
	opacity?: number;
	/** Blur strength (Gaussian sigma in px at a 1920px-wide frame). */
	blurX?: number;
	blurY?: number;
	/** Canvas-space mask; white = visible. `key` must change when the shape does. */
	mask?: { key: string; draw: (ctx: MaskCtx, width: number, height: number) => void };
	/** Solid colour washed over the clip (dip to black / white). */
	overlay?: { color: string; opacity: number };
}

export type TransitionGroup = "basic" | "slide" | "zoom" | "space" | "wipe" | "shape" | "fx";

export interface TransitionDefinition {
	id: string;
	name: string;
	group: TransitionGroup;
	keywords: string[];
	outgoing: (p: number) => TransitionFrame;
	incoming: (p: number) => TransitionFrame;
}

export const TRANSITION_GROUPS: Array<{ key: TransitionGroup; title: string }> = [
	{ key: "basic", title: "Basic" },
	{ key: "slide", title: "Slide & push" },
	{ key: "zoom", title: "Zoom & spin" },
	{ key: "space", title: "3D" },
	{ key: "wipe", title: "Wipes" },
	{ key: "shape", title: "Shapes" },
	{ key: "fx", title: "Effects" },
];

// ------------------------------------------------------------------ easing
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) =>
	t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t * t;
const easeOutBack = (t: number) => {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};
/** 0 -> 1 over the first half, stays 1 after. */
const firstHalf = (p: number) => clamp01(p * 2);
/** 0 until the midpoint, then 0 -> 1. */
const secondHalf = (p: number) => clamp01(p * 2 - 1);
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

const NONE: TransitionFrame = {};
const HIDDEN: TransitionFrame = { opacity: 0 };

// ------------------------------------------------------------ mask helpers
type Dir = "left" | "right" | "up" | "down";
const DIRS: Array<{ dir: Dir; label: string; x: number; y: number }> = [
	{ dir: "left", label: "left", x: -1, y: 0 },
	{ dir: "right", label: "right", x: 1, y: 0 },
	{ dir: "up", label: "up", x: 0, y: -1 },
	{ dir: "down", label: "down", x: 0, y: 1 },
];

function linearReveal(dir: Dir, e: number, soft = 0.06) {
	return {
		key: `lin:${dir}:${r4(e)}`,
		draw: (ctx: MaskCtx, w: number, h: number) => {
			const horizontal = dir === "left" || dir === "right";
			const len = horizontal ? w : h;
			const edge = soft * len;
			// Reveal travels from the side the motion starts on.
			const head = e * (len + edge);
			let x0 = 0;
			let y0 = 0;
			let x1 = 0;
			let y1 = 0;
			if (dir === "right") [x0, x1] = [head, head - edge];
			if (dir === "left") [x0, x1] = [w - head, w - head + edge];
			if (dir === "down") [y0, y1] = [head, head - edge];
			if (dir === "up") [y0, y1] = [h - head, h - head + edge];
			const g = horizontal
				? ctx.createLinearGradient(x0, 0, x1, 0)
				: ctx.createLinearGradient(0, y0, 0, y1);
			g.addColorStop(0, "rgba(255,255,255,0)");
			g.addColorStop(1, "rgba(255,255,255,1)");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
		},
	};
}

function diagonalReveal(e: number) {
	return {
		key: `diag:${r4(e)}`,
		draw: (ctx: MaskCtx, w: number, h: number) => {
			const len = w + h;
			const edge = 0.08 * len;
			const head = e * (len + edge);
			// Gradient along the (1,1) direction, from the top-left corner.
			const ux = w / Math.hypot(w, h);
			const uy = h / Math.hypot(w, h);
			const d0 = (head / len) * Math.hypot(w, h);
			const d1 = ((head - edge) / len) * Math.hypot(w, h);
			const g = ctx.createLinearGradient(ux * d0, uy * d0, ux * d1, uy * d1);
			g.addColorStop(0, "rgba(255,255,255,0)");
			g.addColorStop(1, "rgba(255,255,255,1)");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
		},
	};
}

function radialReveal(e: number, invert = false) {
	return {
		key: `circ:${invert}:${r4(e)}`,
		draw: (ctx: MaskCtx, w: number, h: number) => {
			const maxR = Math.hypot(w, h) / 2;
			const soft = maxR * 0.05;
			const r = e * (maxR + soft);
			const g = ctx.createRadialGradient(
				w / 2,
				h / 2,
				Math.max(0, r - soft),
				w / 2,
				h / 2,
				Math.max(0.01, r),
			);
			const inside = invert ? "rgba(255,255,255,0)" : "rgba(255,255,255,1)";
			const outside = invert ? "rgba(255,255,255,1)" : "rgba(255,255,255,0)";
			g.addColorStop(0, inside);
			g.addColorStop(1, outside);
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
		},
	};
}

function pathReveal(name: string, e: number, build: (ctx: MaskCtx, w: number, h: number, e: number) => void) {
	return {
		key: `${name}:${r4(e)}`,
		draw: (ctx: MaskCtx, w: number, h: number) => {
			ctx.fillStyle = "#fff";
			ctx.beginPath();
			build(ctx, w, h, e);
			ctx.fill();
		},
	};
}

// --------------------------------------------------------------- library
const defs: TransitionDefinition[] = [];
const add = (def: TransitionDefinition) => defs.push(def);

// Basic
add({
	id: "dissolve",
	name: "Dissolve",
	group: "basic",
	keywords: ["fade", "cross", "mix", "dissolve"],
	outgoing: () => NONE,
	incoming: (p) => ({ opacity: easeInOut(p) }),
});
add({
	id: "dip-black",
	name: "Fade to black",
	group: "basic",
	keywords: ["fade", "black", "dip"],
	outgoing: (p) =>
		p < 0.5 ? { overlay: { color: "#000", opacity: easeInOut(firstHalf(p)) } } : HIDDEN,
	incoming: (p) =>
		p < 0.5 ? HIDDEN : { overlay: { color: "#000", opacity: 1 - easeInOut(secondHalf(p)) } },
});
add({
	id: "dip-white",
	name: "Flash",
	group: "basic",
	keywords: ["flash", "white", "bright", "dip"],
	outgoing: (p) =>
		p < 0.5 ? { overlay: { color: "#fff", opacity: easeIn(firstHalf(p)) } } : HIDDEN,
	incoming: (p) =>
		p < 0.5 ? HIDDEN : { overlay: { color: "#fff", opacity: 1 - easeOut(secondHalf(p)) } },
});
add({
	id: "blur",
	name: "Blur",
	group: "basic",
	keywords: ["blur", "soft", "focus"],
	outgoing: (p) => ({ blurX: 40 * easeInOut(firstHalf(p)), blurY: 40 * easeInOut(firstHalf(p)) }),
	incoming: (p) => {
		const b = 40 * (1 - easeInOut(secondHalf(p)));
		return { opacity: easeInOut(clamp01((p - 0.3) / 0.4)), blurX: b, blurY: b };
	},
});

// Slide & push
for (const { dir, label, x, y } of DIRS) {
	add({
		id: `slide-${dir}`,
		name: `Slide ${label}`,
		group: "slide",
		keywords: ["slide", "move", dir],
		outgoing: () => NONE,
		incoming: (p) => {
			const e = easeInOut(p);
			return { dx: -x * (1 - e), dy: -y * (1 - e) };
		},
	});
}
for (const { dir, label, x, y } of DIRS) {
	add({
		id: `push-${dir}`,
		name: `Push ${label}`,
		group: "slide",
		keywords: ["push", "move", dir],
		outgoing: (p) => {
			const e = easeInOut(p);
			return { dx: x * e, dy: y * e };
		},
		incoming: (p) => {
			const e = easeInOut(p);
			return { dx: -x * (1 - e), dy: -y * (1 - e) };
		},
	});
}
for (const { dir, label, x } of DIRS.slice(0, 2)) {
	add({
		id: `whip-${dir}`,
		name: `Whip ${label}`,
		group: "slide",
		keywords: ["whip", "swish", "fast", "motion blur", dir],
		outgoing: (p) => {
			const e = easeIn(p);
			return { dx: x * e, blurX: 70 * Math.sin(p * Math.PI) };
		},
		incoming: (p) => {
			const e = easeOut(p);
			return { dx: -x * (1 - e), blurX: 70 * Math.sin(p * Math.PI) };
		},
	});
}
add({
	id: "bounce",
	name: "Bounce in",
	group: "slide",
	keywords: ["bounce", "spring", "slide"],
	outgoing: () => NONE,
	incoming: (p) => ({ dy: 1 - easeOutBack(p) }),
});

// Zoom & spin
add({
	id: "zoom-in",
	name: "Zoom in",
	group: "zoom",
	keywords: ["zoom", "in", "punch"],
	outgoing: (p) => ({ scale: 1 + 0.8 * easeIn(p), opacity: 1 - easeIn(p) }),
	incoming: (p) => ({ scale: 0.5 + 0.5 * easeOut(p), opacity: easeOut(p) }),
});
add({
	id: "zoom-out",
	name: "Zoom out",
	group: "zoom",
	keywords: ["zoom", "out"],
	outgoing: (p) => ({ scale: 1 - 0.6 * easeIn(p), opacity: 1 - easeIn(p) }),
	incoming: (p) => ({ scale: 1.6 - 0.6 * easeOut(p), opacity: easeOut(p) }),
});
add({
	id: "zoom-blur",
	name: "Zoom blur",
	group: "zoom",
	keywords: ["zoom", "blur", "punch", "impact"],
	outgoing: (p) => {
		const e = easeIn(firstHalf(p));
		return p < 0.5 ? { scale: 1 + 1.2 * e, blurX: 50 * e, blurY: 50 * e } : HIDDEN;
	},
	incoming: (p) => {
		if (p < 0.5) return HIDDEN;
		const e = easeOut(secondHalf(p));
		return { scale: 1.8 - 0.8 * e, blurX: 50 * (1 - e), blurY: 50 * (1 - e) };
	},
});
add({
	id: "spin",
	name: "Spin",
	group: "zoom",
	keywords: ["spin", "rotate", "twirl"],
	outgoing: (p) =>
		p < 0.5
			? { rotate: 180 * easeIn(firstHalf(p)), scale: 1 - easeIn(firstHalf(p)) }
			: HIDDEN,
	incoming: (p) =>
		p < 0.5
			? HIDDEN
			: {
					rotate: -180 * (1 - easeOut(secondHalf(p))),
					scale: easeOut(secondHalf(p)),
				},
});
add({
	id: "rotate",
	name: "Rotate",
	group: "zoom",
	keywords: ["rotate", "turn", "tilt"],
	outgoing: (p) => ({ rotate: -25 * easeInOut(p), scale: 1 + 0.3 * easeInOut(p), opacity: 1 - easeInOut(p) }),
	incoming: (p) => ({ rotate: 25 * (1 - easeInOut(p)), scale: 1.3 - 0.3 * easeInOut(p), opacity: easeInOut(p) }),
});
add({
	id: "squeeze",
	name: "Squeeze",
	group: "zoom",
	keywords: ["squeeze", "squash", "flip"],
	outgoing: (p) => (p < 0.5 ? { scaleX: 1 - easeIn(firstHalf(p)) } : HIDDEN),
	incoming: (p) => (p < 0.5 ? HIDDEN : { scaleX: easeOut(secondHalf(p)) }),
});
add({
	id: "flip",
	name: "Flip",
	group: "zoom",
	keywords: ["flip", "card", "turn"],
	outgoing: (p) => (p < 0.5 ? { scaleX: Math.cos(p * Math.PI), scale: 1 - 0.15 * Math.sin(p * Math.PI) } : HIDDEN),
	incoming: (p) => (p < 0.5 ? HIDDEN : { scaleX: -Math.cos(p * Math.PI), scale: 1 - 0.15 * Math.sin(p * Math.PI) }),
});

// Wipes
for (const { dir, label } of DIRS) {
	add({
		id: `wipe-${dir}`,
		name: `Wipe ${label}`,
		group: "wipe",
		keywords: ["wipe", "reveal", dir],
		outgoing: () => NONE,
		incoming: (p) => ({ mask: linearReveal(dir, easeInOut(p)) }),
	});
}
add({
	id: "wipe-diagonal",
	name: "Diagonal wipe",
	group: "wipe",
	keywords: ["wipe", "diagonal", "corner"],
	outgoing: () => NONE,
	incoming: (p) => ({ mask: diagonalReveal(easeInOut(p)) }),
});
add({
	id: "split",
	name: "Split open",
	group: "wipe",
	keywords: ["split", "doors", "barn", "open"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("split", easeInOut(p), (ctx, w, h, e) => {
			const half = (e * w) / 2;
			ctx.rect(w / 2 - half, 0, half * 2, h);
		}),
	}),
});
add({
	id: "blinds",
	name: "Blinds",
	group: "wipe",
	keywords: ["blinds", "stripes", "venetian"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("blinds", easeInOut(p), (ctx, w, h, e) => {
			const n = 8;
			const strip = h / n;
			for (let i = 0; i < n; i++) ctx.rect(0, i * strip, w, strip * e + 0.5);
		}),
	}),
});
add({
	id: "columns",
	name: "Columns",
	group: "wipe",
	keywords: ["columns", "bars", "stripes"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("columns", p, (ctx, w, h, t) => {
			const n = 10;
			const col = w / n;
			for (let i = 0; i < n; i++) {
				// Staggered: each column starts a little later.
				const local = easeInOut(clamp01(t * 1.6 - (i / n) * 0.6));
				ctx.rect(i * col, 0, col + 0.5, h * local);
			}
		}),
	}),
});
add({
	id: "clock",
	name: "Clock wipe",
	group: "wipe",
	keywords: ["clock", "radial", "sweep"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("clock", easeInOut(p), (ctx, w, h, e) => {
			const r = Math.hypot(w, h);
			ctx.moveTo(w / 2, h / 2);
			ctx.arc(w / 2, h / 2, r, -Math.PI / 2, -Math.PI / 2 + e * Math.PI * 2);
			ctx.closePath();
		}),
	}),
});

// Shapes
add({
	id: "circle",
	name: "Circle",
	group: "shape",
	keywords: ["circle", "iris", "round", "open"],
	outgoing: () => NONE,
	incoming: (p) => ({ mask: radialReveal(easeInOut(p)) }),
});
add({
	id: "circle-close",
	name: "Circle close",
	group: "shape",
	keywords: ["circle", "iris", "close"],
	outgoing: (p) => (p < 0.5 ? { mask: radialReveal(1 - easeInOut(firstHalf(p))) } : HIDDEN),
	incoming: (p) => (p < 0.5 ? HIDDEN : { mask: radialReveal(easeInOut(secondHalf(p))) }),
});
add({
	id: "diamond",
	name: "Diamond",
	group: "shape",
	keywords: ["diamond", "rhombus", "shape"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("diamond", easeInOut(p), (ctx, w, h, e) => {
			const s = e * (w + h) * 0.55;
			ctx.moveTo(w / 2, h / 2 - s);
			ctx.lineTo(w / 2 + s, h / 2);
			ctx.lineTo(w / 2, h / 2 + s);
			ctx.lineTo(w / 2 - s, h / 2);
			ctx.closePath();
		}),
	}),
});
add({
	id: "heart",
	name: "Heart",
	group: "shape",
	keywords: ["heart", "love", "shape"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("heart", easeInOut(p), (ctx, w, h, e) => {
			const s = e * Math.max(w, h) * 1.6;
			const cx = w / 2;
			const cy = h / 2 + s * 0.08;
			ctx.moveTo(cx, cy + s * 0.42);
			ctx.bezierCurveTo(cx - s * 0.62, cy, cx - s * 0.5, cy - s * 0.52, cx, cy - s * 0.2);
			ctx.bezierCurveTo(cx + s * 0.5, cy - s * 0.52, cx + s * 0.62, cy, cx, cy + s * 0.42);
			ctx.closePath();
		}),
	}),
});
add({
	id: "star",
	name: "Star",
	group: "shape",
	keywords: ["star", "shape", "sparkle"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("star", easeInOut(p), (ctx, w, h, e) => {
			const R = e * Math.max(w, h) * 1.1;
			const r = R * 0.45;
			for (let i = 0; i < 10; i++) {
				const a = -Math.PI / 2 + (i * Math.PI) / 5 + e * 1.2;
				const rad = i % 2 === 0 ? R : r;
				const px = w / 2 + rad * Math.cos(a);
				const py = h / 2 + rad * Math.sin(a);
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
		}),
	}),
});

// Effects
function hash(n: number) {
	const s = Math.sin(n * 12.9898) * 43758.5453;
	return s - Math.floor(s);
}
add({
	id: "glitch",
	name: "Glitch",
	group: "fx",
	keywords: ["glitch", "digital", "distort", "error"],
	outgoing: (p) => {
		const step = Math.floor(p * 24);
		const jitter = (hash(step + 1) - 0.5) * 0.08 * Math.sin(p * Math.PI);
		return p < 0.6 ? { dx: jitter } : HIDDEN;
	},
	incoming: (p) => {
		const step = Math.floor(p * 24);
		const jitter = (hash(step + 7) - 0.5) * 0.08 * Math.sin(p * Math.PI);
		return {
			dx: jitter,
			mask: {
				key: `glitch:${step}`,
				draw: (ctx, w, h) => {
					ctx.fillStyle = "#fff";
					const n = 18;
					const band = h / n;
					for (let i = 0; i < n; i++) {
						// More bands switch to the new clip as the transition runs.
						if (hash(i * 31 + step * 3) < p * 1.25 - 0.1) {
							ctx.fillRect(0, i * band, w, band + 0.5);
						}
					}
				},
			},
		};
	},
});
add({
	id: "shake",
	name: "Shake",
	group: "fx",
	keywords: ["shake", "impact", "camera", "earthquake"],
	outgoing: (p) => {
		const a = Math.sin(p * Math.PI) * 0.035;
		return p < 0.5
			? { dx: Math.sin(p * 90) * a, dy: Math.cos(p * 70) * a, scale: 1 + a * 2 }
			: HIDDEN;
	},
	incoming: (p) => {
		const a = Math.sin(p * Math.PI) * 0.035;
		return p < 0.5
			? HIDDEN
			: {
					dx: Math.sin(p * 90) * a,
					dy: Math.cos(p * 70) * a,
					scale: 1 + a * 2,
					overlay: { color: "#fff", opacity: 0.6 * (1 - easeOut(secondHalf(p))) },
				};
	},
});
add({
	id: "flash-zoom",
	name: "Flash zoom",
	group: "fx",
	keywords: ["flash", "zoom", "punch", "beat"],
	outgoing: (p) =>
		p < 0.5
			? {
					scale: 1 + 0.4 * easeIn(firstHalf(p)),
					overlay: { color: "#fff", opacity: easeIn(firstHalf(p)) },
				}
			: HIDDEN,
	incoming: (p) =>
		p < 0.5
			? HIDDEN
			: {
					scale: 1.25 - 0.25 * easeOut(secondHalf(p)),
					overlay: { color: "#fff", opacity: 1 - easeOut(secondHalf(p)) },
				},
});
add({
	id: "burn",
	name: "Light leak",
	group: "fx",
	keywords: ["light", "leak", "film", "warm", "burn"],
	outgoing: (p) => ({
		overlay: { color: "#ff9a3d", opacity: 0.85 * Math.sin(Math.min(p, 0.5) * Math.PI) },
	}),
	incoming: (p) => ({
		opacity: easeInOut(clamp01((p - 0.35) / 0.3)),
		overlay: { color: "#ffb35c", opacity: 0.85 * Math.sin(Math.max(p, 0.5) * Math.PI) },
	}),
});

// ------------------------------------------------------- more transitions
add({
	id: "barn-door",
	name: "Doors open",
	group: "wipe",
	keywords: ["door", "barn", "open", "split", "center"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("barn", easeInOut(p), (ctx, w, h, e) => {
			const half = (w / 2) * e;
			ctx.rect(w / 2 - half, 0, half * 2, h);
		}),
	}),
});
add({
	id: "barn-door-h",
	name: "Doors up/down",
	group: "wipe",
	keywords: ["door", "open", "horizontal", "center"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("barnh", easeInOut(p), (ctx, w, h, e) => {
			const half = (h / 2) * e;
			ctx.rect(0, h / 2 - half, w, half * 2);
		}),
	}),
});
add({
	id: "checker",
	name: "Checkerboard",
	group: "wipe",
	keywords: ["checker", "chess", "squares", "grid"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("checker", p, (ctx, w, h, t) => {
			const cols = 8;
			const rows = Math.max(1, Math.round((cols * h) / w));
			const cw = w / cols;
			const ch = h / rows;
			for (let r = 0; r < rows; r++) {
				for (let c = 0; c < cols; c++) {
					// Half the squares fill first, the other half follow.
					const phase = (r + c) % 2 === 0 ? 0 : 0.4;
					const e = easeInOut(clamp01((t - phase) / 0.6));
					if (e <= 0) continue;
					const sw = cw * e;
					const sh = ch * e;
					ctx.rect(c * cw + (cw - sw) / 2, r * ch + (ch - sh) / 2, sw + 0.5, sh + 0.5);
				}
			}
		}),
	}),
});
add({
	id: "dots",
	name: "Dots",
	group: "shape",
	keywords: ["dots", "circles", "bubbles", "polka"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: {
			key: `dots:${r4(p)}`,
			draw: (ctx: MaskCtx, w: number, h: number) => {
				const cols = 10;
				const cell = w / cols;
				const rows = Math.ceil(h / cell);
				ctx.fillStyle = "#fff";
				for (let r = 0; r <= rows; r++) {
					for (let c = 0; c <= cols; c++) {
						// Dots grow from the left side across the frame.
						const delay = (c / cols) * 0.5;
						const e = easeOut(clamp01((p - delay) / 0.5));
						if (e <= 0) continue;
						ctx.beginPath();
						ctx.arc(c * cell + cell / 2, r * cell + cell / 2, cell * 0.75 * e, 0, Math.PI * 2);
						ctx.fill();
					}
				}
			},
		},
	}),
});
add({
	id: "stripes",
	name: "Diagonal stripes",
	group: "wipe",
	keywords: ["stripes", "diagonal", "lines", "slash"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("stripes", easeInOut(p), (ctx, w, h, e) => {
			const n = 9;
			const span = w + h;
			const band = span / n;
			for (let i = 0; i < n; i++) {
				const x = i * band - h;
				const bw = band * e;
				ctx.moveTo(x, h);
				ctx.lineTo(x + h, 0);
				ctx.lineTo(x + h + bw, 0);
				ctx.lineTo(x + bw, h);
				ctx.closePath();
			}
		}),
	}),
});
add({
	id: "zigzag",
	name: "Zigzag",
	group: "wipe",
	keywords: ["zigzag", "teeth", "saw", "jagged"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("zigzag", easeInOut(p), (ctx, w, h, e) => {
			const teeth = 8;
			const depth = w * 0.06;
			const front = e * (w + depth * 2) - depth;
			ctx.moveTo(0, 0);
			ctx.lineTo(front, 0);
			for (let i = 0; i <= teeth * 2; i++) {
				const y = (i / (teeth * 2)) * h;
				ctx.lineTo(front + (i % 2 === 0 ? 0 : depth), y);
			}
			ctx.lineTo(0, h);
			ctx.closePath();
		}),
	}),
});
add({
	id: "triangle",
	name: "Triangle",
	group: "shape",
	keywords: ["triangle", "shape", "reveal"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("tri", easeInOut(p), (ctx, w, h, e) => {
			const r = Math.hypot(w, h) * 1.1 * e;
			const cx = w / 2;
			const cy = h / 2 + r * 0.15;
			for (let i = 0; i < 3; i++) {
				const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
				const x = cx + Math.cos(a) * r;
				const y = cy + Math.sin(a) * r;
				if (i === 0) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			}
			ctx.closePath();
		}),
	}),
});
add({
	id: "hexagon",
	name: "Hexagon",
	group: "shape",
	keywords: ["hexagon", "honeycomb", "shape"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("hex", easeInOut(p), (ctx, w, h, e) => {
			const r = (Math.hypot(w, h) / 2) * 1.16 * e;
			for (let i = 0; i < 6; i++) {
				const a = (i * Math.PI) / 3 + (1 - e) * 1.2;
				const x = w / 2 + Math.cos(a) * r;
				const y = h / 2 + Math.sin(a) * r;
				if (i === 0) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			}
			ctx.closePath();
		}),
	}),
});
add({
	id: "pull-in",
	name: "Pull in",
	group: "zoom",
	keywords: ["pull", "zoom", "push in", "dive"],
	outgoing: (p) => ({ scale: 1 + 0.6 * easeIn(p), opacity: 1 - easeIn(clamp01((p - 0.4) / 0.6)) }),
	incoming: (p) => ({ scale: 0.6 + 0.4 * easeOut(p), opacity: easeOut(clamp01(p / 0.6)) }),
});
add({
	id: "pull-out",
	name: "Pull out",
	group: "zoom",
	keywords: ["pull", "zoom out", "back", "away"],
	outgoing: (p) => ({ scale: 1 - 0.4 * easeIn(p), opacity: 1 - easeIn(clamp01((p - 0.4) / 0.6)) }),
	incoming: (p) => ({ scale: 1.6 - 0.6 * easeOut(p), opacity: easeOut(clamp01(p / 0.6)) }),
});
add({
	id: "spin-blur",
	name: "Spin blur",
	group: "zoom",
	keywords: ["spin", "blur", "rotate", "twist", "whirl"],
	outgoing: (p) =>
		p < 0.5
			? { rotate: 90 * easeIn(firstHalf(p)), scale: 1 + 0.3 * easeIn(firstHalf(p)), blurX: 40 * easeIn(firstHalf(p)), blurY: 40 * easeIn(firstHalf(p)) }
			: HIDDEN,
	incoming: (p) =>
		p < 0.5
			? HIDDEN
			: {
					rotate: -90 * (1 - easeOut(secondHalf(p))),
					scale: 1.3 - 0.3 * easeOut(secondHalf(p)),
					blurX: 40 * (1 - easeOut(secondHalf(p))),
					blurY: 40 * (1 - easeOut(secondHalf(p))),
				},
});
add({
	id: "elastic-slide",
	name: "Elastic slide",
	group: "slide",
	keywords: ["elastic", "bounce", "slide", "spring", "overshoot"],
	outgoing: (p) => ({ dx: -0.35 * easeIn(p), opacity: 1 - easeIn(p) }),
	incoming: (p) => ({ dx: 1 - easeOutBack(clamp01(p)) }),
});
add({
	id: "drop",
	name: "Drop in",
	group: "slide",
	keywords: ["drop", "fall", "bounce", "gravity"],
	outgoing: () => NONE,
	incoming: (p) => {
		const t = clamp01(p);
		// Simple bounce: fall then two decaying hops.
		const n1 = 7.5625;
		const d1 = 2.75;
		let b: number;
		let x = t;
		if (x < 1 / d1) b = n1 * x * x;
		else if (x < 2 / d1) b = n1 * (x -= 1.5 / d1) * x + 0.75;
		else if (x < 2.5 / d1) b = n1 * (x -= 2.25 / d1) * x + 0.9375;
		else b = n1 * (x -= 2.625 / d1) * x + 0.984375;
		return { dy: -(1 - b) };
	},
});
add({
	id: "flash-color",
	name: "Color flash",
	group: "basic",
	keywords: ["flash", "pink", "color", "pop", "party"],
	outgoing: (p) =>
		p < 0.5 ? { overlay: { color: "#ff3d8b", opacity: easeIn(firstHalf(p)) } } : HIDDEN,
	incoming: (p) =>
		p < 0.5 ? HIDDEN : { overlay: { color: "#7a3cff", opacity: 1 - easeOut(secondHalf(p)) } },
});
add({
	id: "stretch",
	name: "Stretch",
	group: "zoom",
	keywords: ["stretch", "squash", "elastic", "warp"],
	outgoing: (p) =>
		p < 0.5 ? { scaleX: 1 + 2 * easeIn(firstHalf(p)), scaleY: 1 - 0.6 * easeIn(firstHalf(p)), opacity: 1 - firstHalf(p) * 0.3 } : HIDDEN,
	incoming: (p) =>
		p < 0.5
			? HIDDEN
			: { scaleX: 3 - 2 * easeOut(secondHalf(p)), scaleY: 0.4 + 0.6 * easeOut(secondHalf(p)) },
});
add({
	id: "ripple",
	name: "Ripple",
	group: "fx",
	keywords: ["ripple", "wave", "water", "dream"],
	outgoing: (p) => ({ scale: 1 + 0.06 * Math.sin(p * Math.PI * 3), blurX: 18 * Math.sin(p * Math.PI), blurY: 18 * Math.sin(p * Math.PI) }),
	incoming: (p) => ({
		opacity: easeInOut(p),
		scale: 1 + 0.06 * Math.sin((1 - p) * Math.PI * 3),
		blurX: 18 * Math.sin(p * Math.PI),
		blurY: 18 * Math.sin(p * Math.PI),
	}),
});

// ------------------------------------------------------------------ more (AOSO CUT)
add({
	id: "whip-pan",
	name: "Whip pan",
	group: "slide",
	keywords: ["whip", "pan", "swish", "fast", "blur", "slide"],
	outgoing: (p) => {
		const e = easeInOut(p);
		return { dx: -0.6 * e, blurX: 60 * Math.sin(p * Math.PI), opacity: 1 - clamp01((p - 0.5) * 4) };
	},
	incoming: (p) => {
		const e = easeInOut(p);
		return { dx: 0.6 * (1 - e), blurX: 60 * Math.sin(p * Math.PI), opacity: clamp01((p - 0.35) * 4) };
	},
});
add({
	id: "whip-pan-up",
	name: "Whip up",
	group: "slide",
	keywords: ["whip", "tilt", "swish", "up", "blur"],
	outgoing: (p) => ({ dy: -0.6 * easeInOut(p), blurY: 60 * Math.sin(p * Math.PI), opacity: 1 - clamp01((p - 0.5) * 4) }),
	incoming: (p) => ({ dy: 0.6 * (1 - easeInOut(p)), blurY: 60 * Math.sin(p * Math.PI), opacity: clamp01((p - 0.35) * 4) }),
});
add({
	id: "zoom-punch",
	name: "Zoom punch",
	group: "zoom",
	keywords: ["punch", "zoom", "impact", "beat", "hit"],
	outgoing: (p) => ({ scale: 1 + 0.5 * easeInOut(p) ** 2, opacity: 1 - clamp01((p - 0.45) * 5) }),
	incoming: (p) => {
		const e = easeOut(clamp01((p - 0.4) / 0.6));
		return { scale: 1.25 - 0.25 * e, opacity: clamp01((p - 0.4) * 5), blurX: 20 * (1 - e), blurY: 20 * (1 - e) };
	},
});
add({
	id: "film-roll",
	name: "Film roll",
	group: "slide",
	keywords: ["film", "roll", "reel", "vertical", "cinema"],
	outgoing: (p) => ({ dy: -easeInOut(p), blurY: 25 * Math.sin(p * Math.PI) }),
	incoming: (p) => ({ dy: 1 - easeInOut(p), blurY: 25 * Math.sin(p * Math.PI) }),
});
add({
	id: "light-flash",
	name: "Light leak flash",
	group: "fx",
	keywords: ["light", "leak", "flash", "warm", "glow", "burn"],
	outgoing: (p) => ({ overlay: { color: "#ffb347", opacity: clamp01(p * 2) * 0.85 } }),
	incoming: (p) => ({
		opacity: clamp01((p - 0.4) * 3),
		overlay: { color: "#ffb347", opacity: clamp01((1 - p) * 2) * 0.85 },
	}),
});
add({
	id: "iris-square",
	name: "Square iris",
	group: "shape",
	keywords: ["square", "box", "iris", "shape", "reveal"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("iris-square", easeInOut(p), (ctx, w, h, e) => {
			const size = e * Math.hypot(w, h);
			ctx.rect(w / 2 - size / 2, h / 2 - size / 2, size, size);
		}),
	}),
});
add({
	id: "rotate-zoom",
	name: "Twist zoom",
	group: "zoom",
	keywords: ["twist", "rotate", "zoom", "spin", "vortex"],
	outgoing: (p) => ({ rotate: 90 * easeInOut(p), scale: 1 + 1.2 * easeInOut(p), opacity: 1 - clamp01((p - 0.5) * 3) }),
	incoming: (p) => ({
		rotate: -90 * (1 - easeInOut(p)),
		scale: 0.3 + 0.7 * easeInOut(p),
		opacity: clamp01((p - 0.3) * 3),
	}),
});
add({
	id: "split-vertical",
	name: "Center reveal",
	group: "wipe",
	keywords: ["split", "open", "doors", "vertical", "middle"],
	outgoing: () => NONE,
	incoming: (p) => ({
		mask: pathReveal("split-vertical", easeInOut(p), (ctx, w, h, e) => {
			const half = (e * h) / 2;
			ctx.rect(0, h / 2 - half, w, half * 2);
		}),
	}),
});

for (const def of SHAPE_TRANSITIONS) add(def);
for (const def of MORE_TRANSITIONS) add(def);
for (const def of EXTRA_TRANSITIONS) add(def);
for (const def of SPACE_TRANSITIONS) add(def);

/**
 * These draw the same as another one. They are not offered any more, but a
 * project that uses one still finds it, and plays as it did.
 */
const REPEATS = new Set([
	"push-smooth-left", "push-smooth-right", "push-smooth-up", "push-smooth-down", // push-*
	"hard-wipe-left", "hard-wipe-right", "hard-wipe-up", "hard-wipe-down", // wipe-*
	"barn-door", // split
	"split-vertical", // barn-door-h
	"pinwheel", // x-fan-4
	"clock-double", // x-fan-2
	"wipe-diagonal", // x-wipe-down-right
	"zigzag", // x-zigzag-right
	"wave-wipe", // x-wave-right
	"elastic-slide", // x-back-slide-left
	"x-jitter-2", // between x-jitter-1 and x-jitter-3
]);

/** Everything the panel offers. */
export const TRANSITIONS: TransitionDefinition[] = defs.filter((d) => !REPEATS.has(d.id));

const byId = new Map(defs.map((d) => [d.id, d]));

export function getTransitionDefinition(id: string): TransitionDefinition | null {
	return byId.get(id) ?? null;
}

export const DEFAULT_TRANSITION_DURATION = 0.5;
export const MIN_TRANSITION_DURATION = 0.1;
export const MAX_TRANSITION_DURATION = 3;
