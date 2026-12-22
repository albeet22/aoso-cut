// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The third transition set: more families made from movement, scale,
 * rotation, blur, colour and masks. Every id starts with "x-".
 */
import type { MaskCtx, TransitionDefinition, TransitionFrame } from "./definitions";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t * t;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const NONE: TransitionFrame = {};

/** Overshoots a little, then settles. */
function easeBack(t: number): number {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

/** A springy settle. */
function easeElastic(t: number): number {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
}

/** Lands and bounces. */
function easeBounce(t: number): number {
	const n1 = 7.5625;
	const d1 = 2.75;
	if (t < 1 / d1) return n1 * t * t;
	if (t < 2 / d1) return n1 * (t - 1.5 / d1) ** 2 + 0.75;
	if (t < 2.5 / d1) return n1 * (t - 2.25 / d1) ** 2 + 0.9375;
	return n1 * (t - 2.625 / d1) ** 2 + 0.984375;
}

function hash(n: number): number {
	const x = Math.sin(n * 91.7 + 17.3) * 43758.5453;
	return x - Math.floor(x);
}

function reveal(name: string, p: number, draw: (ctx: MaskCtx, w: number, h: number) => void): TransitionFrame {
	return {
		mask: {
			key: `x:${name}:${r4(p)}`,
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
const DIAG: Dir[] = [
	{ id: "up-left", name: "up-left", ar: "أعلى يسار", x: -1, y: -1 },
	{ id: "up-right", name: "up-right", ar: "أعلى يمين", x: 1, y: -1 },
	{ id: "down-left", name: "down-left", ar: "أسفل يسار", x: -1, y: 1 },
	{ id: "down-right", name: "down-right", ar: "أسفل يمين", x: 1, y: 1 },
];
const DIRS8 = [...DIRS4, ...DIAG];

const out: TransitionDefinition[] = [];
const add = (def: TransitionDefinition) => out.push(def);

// ------------------------------------------------------------------ slide families
for (const d of DIRS8) {
	add({
		id: `x-elastic-${d.id}`,
		name: `Elastic push ${d.name}`,
		group: "slide",
		keywords: ["elastic", "spring", "push", "bouncy", d.name, d.ar],
		outgoing: (p) => {
			const e = easeElastic(p);
			return { dx: d.x * e, dy: d.y * e };
		},
		incoming: (p) => {
			const e = easeElastic(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e) };
		},
	});
	add({
		id: `x-zoom-slide-${d.id}`,
		name: `Zoom slide ${d.name}`,
		group: "slide",
		keywords: ["zoom", "slide", "push", d.name, d.ar],
		outgoing: (p) => {
			const e = easeInOut(p);
			return { dx: d.x * e, dy: d.y * e, scale: 1 - 0.25 * Math.sin(Math.PI * p) };
		},
		incoming: (p) => {
			const e = easeInOut(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e), scale: 1 - 0.25 * Math.sin(Math.PI * p) };
		},
	});
	add({
		id: `x-back-slide-${d.id}`,
		name: `Overshoot slide ${d.name}`,
		group: "slide",
		keywords: ["overshoot", "slide", "cover", "snappy", d.name, d.ar],
		outgoing: (p) => ({ scale: 1 - 0.08 * easeInOut(p), opacity: 1 - 0.4 * easeInOut(p) }),
		incoming: (p) => {
			const e = easeBack(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e) };
		},
	});
}
for (const d of DIAG) {
	add({
		id: `x-push-${d.id}`,
		name: `Push ${d.name}`,
		group: "slide",
		keywords: ["push", "diagonal", d.name, d.ar],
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
		id: `x-cover-${d.id}`,
		name: `Cover ${d.name}`,
		group: "slide",
		keywords: ["cover", "diagonal", "slide over", d.name, d.ar],
		outgoing: () => NONE,
		incoming: (p) => {
			const e = easeOut(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e) };
		},
	});
	add({
		id: `x-blur-slide-${d.id}`,
		name: `Blur slide ${d.name}`,
		group: "slide",
		keywords: ["blur", "slide", "motion", "diagonal", d.name, d.ar],
		outgoing: (p) => {
			const e = easeIn(p);
			return { dx: d.x * e, dy: d.y * e, blurX: 40 * Math.sin(Math.PI * p), blurY: 40 * Math.sin(Math.PI * p) };
		},
		incoming: (p) => {
			const e = easeOut(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e), blurX: 40 * Math.sin(Math.PI * p), blurY: 40 * Math.sin(Math.PI * p) };
		},
	});
}
for (const d of DIRS4) {
	add({
		id: `x-bounce-in-${d.id}`,
		name: `Bounce in ${d.name}`,
		group: "slide",
		keywords: ["bounce", "drop", "land", d.name, d.ar],
		outgoing: (p) => ({ opacity: 1 - 0.5 * p }),
		incoming: (p) => {
			const e = easeBounce(p);
			return { dx: -d.x * (1 - e), dy: -d.y * (1 - e) };
		},
	});
	add({
		id: `x-zoom-blur-${d.id}`,
		name: `Speed zoom ${d.name}`,
		group: "zoom",
		keywords: ["speed", "zoom", "blur", "fast", d.name, d.ar],
		outgoing: (p) => {
			const e = easeIn(p);
			return { dx: d.x * e * 0.5, dy: d.y * e * 0.5, scale: 1 + e, blurX: 50 * e * Math.abs(d.x || 0.3), blurY: 50 * e * Math.abs(d.y || 0.3), opacity: 1 - e * 0.6 };
		},
		incoming: (p) => {
			const e = 1 - easeOut(p);
			// Starts out of the frame, so nothing of it shows before it flies in.
			return { dx: -d.x * e, dy: -d.y * e, scale: 1 - 0.4 * e, blurX: 50 * e * Math.abs(d.x || 0.3), blurY: 50 * e * Math.abs(d.y || 0.3) };
		},
	});
}

// ------------------------------------------------------------------ zoom & spin
for (const d of DIAG) {
	for (const cw of [true, false]) {
		const sign = cw ? 1 : -1;
		add({
			id: `x-swing-${d.id}-${cw ? "cw" : "ccw"}`,
			name: `Swing in ${d.name} ${cw ? "clockwise" : "anticlockwise"}`,
			group: "zoom",
			keywords: ["swing", "rotate", "spin", "corner", d.name, d.ar],
			outgoing: (p) => ({ opacity: 1 - easeIn(p) * 0.7, scale: 1 - 0.1 * p }),
			incoming: (p) => {
				const e = easeOut(p);
				return { rotate: sign * 90 * (1 - e), dx: -d.x * 0.6 * (1 - e), dy: -d.y * 0.6 * (1 - e), scale: 0.5 + 0.5 * e };
			},
		});
	}
}
add({
	id: "x-spin-zoom-in",
	name: "Spin zoom in",
	group: "zoom",
	keywords: ["spin", "zoom", "twist", "in"],
	outgoing: (p) => {
		const e = easeIn(p);
		return { rotate: 180 * e, scale: 1 + 2 * e, opacity: 1 - e };
	},
	incoming: (p) => {
		const e = easeOut(p);
		return { rotate: -180 * (1 - e), scale: 0.2 + 0.8 * e, opacity: clamp01(p * 2) };
	},
});
add({
	id: "x-spin-zoom-out",
	name: "Spin zoom out",
	group: "zoom",
	keywords: ["spin", "zoom", "twist", "out"],
	outgoing: (p) => {
		const e = easeIn(p);
		return { rotate: -180 * e, scale: 1 - 0.9 * e, opacity: 1 - e };
	},
	incoming: (p) => {
		const e = easeOut(p);
		return { rotate: 180 * (1 - e), scale: 3 - 2 * e, opacity: clamp01(p * 2) };
	},
});
add({
	id: "x-twist",
	name: "Twist",
	group: "zoom",
	keywords: ["twist", "rotate", "blur"],
	outgoing: (p) => ({ rotate: 30 * easeIn(p), blurX: 30 * p, blurY: 30 * p, opacity: 1 - easeIn(p) }),
	incoming: (p) => ({ rotate: -30 * (1 - easeOut(p)), blurX: 30 * (1 - p), blurY: 30 * (1 - p), opacity: easeOut(p) }),
});
add({
	id: "x-flip-v",
	name: "Flip vertical",
	group: "zoom",
	keywords: ["flip", "card", "vertical", "3d"],
	outgoing: (p) => (p < 0.5 ? { scaleY: Math.max(0.001, Math.cos(Math.PI * p)) } : { opacity: 0 }),
	incoming: (p) => (p < 0.5 ? { opacity: 0 } : { scaleY: Math.max(0.001, -Math.cos(Math.PI * p)) }),
});
add({
	id: "x-flip-h-bounce",
	name: "Flip with bounce",
	group: "zoom",
	keywords: ["flip", "card", "bounce", "3d"],
	outgoing: (p) => (p < 0.4 ? { scaleX: Math.max(0.001, Math.cos((Math.PI / 2) * (p / 0.4))) } : { opacity: 0 }),
	incoming: (p) => (p < 0.4 ? { opacity: 0 } : { scaleX: Math.max(0.001, easeBack((p - 0.4) / 0.6)) }),
});
add({
	id: "x-squeeze-v",
	name: "Squeeze vertical",
	group: "zoom",
	keywords: ["squeeze", "squash", "vertical"],
	outgoing: (p) => ({ scaleY: Math.max(0.001, 1 - easeIn(p)) }),
	incoming: (p) => ({ scaleY: Math.max(0.001, easeOut(p)) }),
});
add({
	id: "x-stretch-h",
	name: "Stretch horizontal",
	group: "zoom",
	keywords: ["stretch", "horizontal", "warp"],
	outgoing: (p) => ({ scaleX: 1 + 3 * easeIn(p), opacity: 1 - easeIn(p), blurX: 40 * p }),
	incoming: (p) => ({ scaleX: 1 + 3 * (1 - easeOut(p)), opacity: easeOut(p), blurX: 40 * (1 - p) }),
});
add({
	id: "x-pop-in",
	name: "Pop in",
	group: "zoom",
	keywords: ["pop", "bounce", "scale", "fun"],
	outgoing: (p) => ({ scale: 1 - 0.2 * easeIn(p), opacity: 1 - easeIn(p) }),
	incoming: (p) => ({ scale: Math.max(0.001, easeBack(p)), opacity: clamp01(p * 3) }),
});
add({
	id: "x-jelly",
	name: "Jelly",
	group: "zoom",
	keywords: ["jelly", "wobble", "bounce", "fun"],
	outgoing: (p) => ({ opacity: 1 - easeIn(p) }),
	incoming: (p) => {
		const w = Math.sin(p * Math.PI * 5) * (1 - p) * 0.25;
		return { scaleX: 1 + w, scaleY: 1 - w, opacity: clamp01(p * 3) };
	},
});
for (const [id, name, amount] of [["x-jitter-1", "Jitter cut", 0.03], ["x-jitter-2", "Strong jitter", 0.07], ["x-jitter-3", "Camera bump", 0.12]] as const) {
	add({
		id,
		name,
		group: "fx",
		keywords: ["jitter", "shake", "bump", "camera", "glitch"],
		outgoing: (p) => {
			const k = Math.floor(p * 20);
			return p < 0.5 ? { dx: (hash(k) - 0.5) * amount * 2, dy: (hash(k + 9) - 0.5) * amount * 2 } : { opacity: 0 };
		},
		incoming: (p) => {
			const k = Math.floor(p * 20);
			const fall = 1 - p;
			return p < 0.5 ? { opacity: 0 } : { dx: (hash(k + 3) - 0.5) * amount * 2 * fall, dy: (hash(k + 5) - 0.5) * amount * 2 * fall };
		},
	});
}

// ------------------------------------------------------------------ colour
const DIP_COLOURS: Array<[string, string, string]> = [
	["green", "green", "#16a34a"], ["orange", "orange", "#f97316"], ["gold", "gold", "#d4a017"], ["navy", "navy", "#0b1f4d"],
	["maroon", "maroon", "#6b0f1a"], ["cream", "cream", "#f6edd9"], ["mint", "mint", "#98ffcc"], ["lavender", "lavender", "#b9a7ff"],
	["coral", "coral", "#ff6f61"], ["sky", "sky blue", "#7dd3fc"], ["grey", "grey", "#6b7280"], ["brown", "brown", "#7c4a2d"],
];
for (const [id, name, color] of DIP_COLOURS) {
	add({
		id: `x-dip-${id}`,
		name: `Dip to ${name}`,
		group: "basic",
		keywords: ["dip", "colour", "color", "fade", name],
		outgoing: (p) => ({ overlay: { color, opacity: clamp01(p * 2) }, opacity: p < 0.5 ? 1 : 0 }),
		incoming: (p) => ({ overlay: { color, opacity: clamp01(2 - p * 2) }, opacity: p < 0.5 ? 0 : 1 }),
	});
}
for (const [id, name, color] of [["white", "White", "#ffffff"], ["red", "Red", "#ff2d2d"], ["blue", "Blue", "#3b82f6"], ["pink", "Pink", "#ff4fa3"], ["yellow", "Yellow", "#ffd400"], ["purple", "Purple", "#8b5cf6"]] as const) {
	add({
		id: `x-flash-${id}`,
		name: `${name} flash`,
		group: "basic",
		keywords: ["flash", "blink", "quick", name.toLowerCase()],
		// Lights up just before the cut, then fades off the new clip.
		outgoing: (p) => ({ overlay: { color, opacity: clamp01((p - 0.3) * 5) }, opacity: p < 0.5 ? 1 : 0 }),
		incoming: (p) => ({ overlay: { color, opacity: (1 - clamp01(p * 2 - 1)) ** 2 }, opacity: p < 0.5 ? 0 : 1 }),
	});
}
add({
	id: "x-burn-white",
	name: "Overexpose",
	group: "basic",
	keywords: ["overexpose", "burn", "white", "bright", "light"],
	outgoing: (p) => {
		const e = easeIn(clamp01(p * 2));
		return { overlay: { color: "#fff8e7", opacity: e }, blurX: 20 * e, blurY: 20 * e, opacity: p < 0.5 ? 1 : 0 };
	},
	incoming: (p) => {
		const e = 1 - easeOut(clamp01(p * 2 - 1));
		return { overlay: { color: "#fff8e7", opacity: e }, blurX: 20 * e, blurY: 20 * e, opacity: p < 0.5 ? 0 : 1 };
	},
});
add({
	id: "x-cross-zoom",
	name: "Cross zoom",
	group: "zoom",
	keywords: ["cross", "zoom", "dissolve", "blur"],
	outgoing: (p) => ({ scale: 1 + easeIn(p) * 0.8, blurX: 35 * p, blurY: 35 * p, opacity: 1 - easeInOut(p) }),
	incoming: (p) => ({ scale: 1.8 - 0.8 * easeOut(p), blurX: 35 * (1 - p), blurY: 35 * (1 - p), opacity: easeInOut(p) }),
});

// ------------------------------------------------------------------ wipes
for (const [count, angle] of [[6, 45], [12, 45], [6, -45], [12, -45]] as const) {
	add({
		id: `x-diag-blinds-${count}-${angle > 0 ? "a" : "b"}`,
		name: `Diagonal blinds ×${count}${angle > 0 ? "" : " (mirrored)"}`,
		group: "wipe",
		keywords: ["blinds", "diagonal", "stripes", "ستائر"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`diag-blinds-${count}-${angle}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				const span = Math.hypot(w, h);
				const band = span / count;
				ctx.save();
				ctx.translate(w / 2, h / 2);
				ctx.rotate((angle * Math.PI) / 180);
				for (let i = 0; i < count; i++) ctx.fillRect(-span / 2 + i * band, -span / 2, band * e + 1, span);
				ctx.restore();
			}),
	});
}
for (const vertical of [false, true]) {
	for (const count of [5, 9, 15]) {
		add({
			id: `x-center-blinds-${vertical ? "v" : "h"}-${count}`,
			name: `${vertical ? "Vertical" : "Horizontal"} blinds from centre ×${count}`,
			group: "wipe",
			keywords: ["blinds", "centre", "center", "stagger", "ستائر"],
			outgoing: () => NONE,
			incoming: (p) =>
				reveal(`center-blinds-${vertical}-${count}`, p, (ctx, w, h) => {
					const mid = (count - 1) / 2;
					for (let i = 0; i < count; i++) {
						const delay = (Math.abs(i - mid) / Math.max(1, mid)) * 0.45;
						const e = easeOut(clamp01((p - delay) / 0.55));
						if (vertical) {
							const cw = w / count;
							ctx.fillRect(i * cw + (cw * (1 - e)) / 2, 0, cw * e + 1, h);
						} else {
							const ch = h / count;
							ctx.fillRect(0, i * ch + (ch * (1 - e)) / 2, w, ch * e + 1);
						}
					}
				}),
		});
	}
}
for (const vertical of [false, true]) {
	for (const count of [6, 12]) {
		add({
			id: `x-comb-${vertical ? "v" : "h"}-${count}`,
			name: `${vertical ? "Vertical" : "Horizontal"} comb ×${count}`,
			group: "wipe",
			keywords: ["comb", "interlace", "strips", "slats"],
			outgoing: () => NONE,
			incoming: (p) =>
				reveal(`comb-${vertical}-${count}`, p, (ctx, w, h) => {
					const e = easeInOut(p);
					for (let i = 0; i < count; i++) {
						const fromStart = i % 2 === 0;
						if (vertical) {
							const cw = w / count;
							ctx.fillRect(i * cw, fromStart ? 0 : h * (1 - e), cw + 1, h * e);
						} else {
							const ch = h / count;
							ctx.fillRect(fromStart ? 0 : w * (1 - e), i * ch, w * e, ch + 1);
						}
					}
				}),
		});
	}
}
for (const size of [4, 6, 8, 12]) {
	add({
		id: `x-checker-${size}`,
		name: `Checkerboard ×${size}`,
		group: "wipe",
		keywords: ["checker", "chess", "squares", "grid"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`checker-${size}`, p, (ctx, w, h) => {
				const rows = Math.max(2, Math.round((size * h) / w));
				const cw = w / size;
				const ch = h / rows;
				for (let y = 0; y < rows; y++) {
					for (let x = 0; x < size; x++) {
						const second = (x + y) % 2 === 1;
						const e = easeOut(clamp01((p - (second ? 0.45 : 0)) / 0.55));
						if (e > 0) ctx.fillRect(x * cw, y * ch, cw * e + 1, ch + 1);
					}
				}
			}),
	});
	add({
		id: `x-grid-pop-${size}`,
		name: `Grid pop ×${size}`,
		group: "wipe",
		keywords: ["grid", "squares", "pop", "tiles"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`grid-pop-${size}`, p, (ctx, w, h) => {
				const rows = Math.max(2, Math.round((size * h) / w));
				const cw = w / size;
				const ch = h / rows;
				for (let y = 0; y < rows; y++) {
					for (let x = 0; x < size; x++) {
						const delay = hash(x * 31 + y * 7 + size) * 0.5;
						const e = easeBack(clamp01((p - delay) / 0.5));
						if (e <= 0) continue;
						const s = Math.min(1.15, e);
						ctx.fillRect(x * cw + (cw * (1 - s)) / 2, y * ch + (ch * (1 - s)) / 2, cw * s + 1, ch * s + 1);
					}
				}
			}),
	});
}
for (const d of DIAG) {
	for (const size of [5, 9]) {
		add({
			id: `x-tiles-sweep-${d.id}-${size}`,
			name: `Tile sweep ${d.name} ×${size}`,
			group: "wipe",
			keywords: ["tiles", "sweep", "diagonal", "squares", d.name, d.ar],
			outgoing: () => NONE,
			incoming: (p) =>
				reveal(`tiles-sweep-${d.id}-${size}`, p, (ctx, w, h) => {
					const rows = Math.max(2, Math.round((size * h) / w));
					const cw = w / size;
					const ch = h / rows;
					const maxRank = size + rows - 2;
					for (let y = 0; y < rows; y++) {
						for (let x = 0; x < size; x++) {
							const gx = d.x < 0 ? size - 1 - x : x;
							const gy = d.y < 0 ? rows - 1 - y : y;
							const delay = ((gx + gy) / maxRank) * 0.55;
							const e = easeOut(clamp01((p - delay) / 0.45));
							if (e <= 0) continue;
							ctx.fillRect(x * cw + (cw * (1 - e)) / 2, y * ch + (ch * (1 - e)) / 2, cw * e + 1, ch * e + 1);
						}
					}
				}),
		});
	}
}
for (const vertical of [false, true]) {
	for (const count of [20, 40]) {
		add({
			id: `x-strips-${vertical ? "v" : "h"}-${count}`,
			name: `Random ${vertical ? "vertical" : "horizontal"} strips ×${count}`,
			group: "wipe",
			keywords: ["strips", "random", "lines", "dissolve"],
			outgoing: () => NONE,
			incoming: (p) =>
				reveal(`strips-${vertical}-${count}`, p, (ctx, w, h) => {
					for (let i = 0; i < count; i++) {
						if (hash(i * 13 + count) * 0.85 > p) continue;
						if (vertical) ctx.fillRect((i * w) / count, 0, w / count + 1, h);
						else ctx.fillRect(0, (i * h) / count, w, h / count + 1);
					}
				}),
		});
	}
}
function edgeWipe(id: string, name: string, keywords: string[], edge: (u: number, size: number) => number) {
	for (const d of DIRS4) {
		add({
			id: `${id}-${d.id}`,
			name: `${name} ${d.name}`,
			group: "wipe",
			keywords: [...keywords, d.name, d.ar],
			outgoing: () => NONE,
			incoming: (p) =>
				reveal(`${id}-${d.id}`, p, (ctx, w, h) => {
					const horizontal = d.x !== 0;
					const along = horizontal ? h : w;
					const across = horizontal ? w : h;
					const amp = across * 0.08;
					const front = -amp + (across + amp * 2) * easeInOut(p);
					ctx.beginPath();
					const steps = 48;
					// Build in "front" space, then map to the real direction.
					const pt = (a: number, b: number): [number, number] => {
						const fwd = d.x > 0 || d.y > 0 ? b : across - b;
						return horizontal ? [fwd, a] : [a, fwd];
					};
					ctx.moveTo(...pt(0, 0));
					for (let i = 0; i <= steps; i++) {
						const a = (i / steps) * along;
						ctx.lineTo(...pt(a, front + edge(a / along, amp)));
					}
					ctx.lineTo(...pt(along, 0));
					ctx.closePath();
					ctx.fill();
				}),
		});
	}
}
edgeWipe("x-wave", "Wave wipe", ["wave", "wipe", "water", "curve"], (u, amp) => Math.sin(u * Math.PI * 4) * amp * 0.6);
edgeWipe("x-zigzag", "Zigzag wipe", ["zigzag", "wipe", "teeth", "sharp"], (u, amp) => (Math.abs(((u * 10) % 1) - 0.5) - 0.25) * amp * 2.4);
edgeWipe("x-torn", "Torn paper", ["torn", "paper", "rip", "wipe", "rough"], (u, amp) => (hash(Math.floor(u * 40)) - 0.5) * amp * 0.9 + Math.sin(u * 9) * amp * 0.3);
edgeWipe("x-scallop", "Scallop wipe", ["scallop", "cloud", "round", "wipe"], (u, amp) => -Math.abs(Math.sin(u * Math.PI * 6)) * amp * 0.7);
for (const d of DIAG) {
	add({
		id: `x-wipe-${d.id}`,
		name: `Diagonal wipe ${d.name}`,
		group: "wipe",
		keywords: ["wipe", "diagonal", "hard", d.name, d.ar],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`wipe-${d.id}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				const reach = (w + h) * e;
				// Corner the wipe starts from is opposite to the direction.
				const ox = d.x > 0 ? 0 : w;
				const oy = d.y > 0 ? 0 : h;
				const sx = d.x > 0 ? 1 : -1;
				const sy = d.y > 0 ? 1 : -1;
				ctx.beginPath();
				ctx.moveTo(ox, oy);
				ctx.lineTo(ox + sx * reach, oy);
				ctx.lineTo(ox, oy + sy * reach);
				ctx.closePath();
				ctx.fill();
			}),
	});
}
for (const vertical of [false, true]) {
	add({
		id: `x-split-soft-${vertical ? "v" : "h"}`,
		name: `Soft split ${vertical ? "vertical" : "horizontal"}`,
		group: "wipe",
		keywords: ["split", "soft", "open", "doors", "feather"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`split-soft-${vertical}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				const size = vertical ? w : h;
				const half = (size / 2) * e * 1.3;
				const feather = size * 0.12;
				const c = size / 2;
				const g = vertical ? ctx.createLinearGradient(0, 0, w, 0) : ctx.createLinearGradient(0, 0, 0, h);
				const stop = (v: number) => clamp01(v / size);
				g.addColorStop(0, "rgba(255,255,255,0)");
				g.addColorStop(stop(c - half - feather), "rgba(255,255,255,0)");
				g.addColorStop(stop(c - half), "#fff");
				g.addColorStop(stop(c + half), "#fff");
				g.addColorStop(stop(c + half + feather), "rgba(255,255,255,0)");
				g.addColorStop(1, "rgba(255,255,255,0)");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, w, h);
			}),
	});
	add({
		id: `x-close-${vertical ? "v" : "h"}`,
		name: `Close in ${vertical ? "from sides" : "from top and bottom"}`,
		group: "wipe",
		keywords: ["close", "barn", "doors", "shut"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`close-${vertical}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				if (vertical) {
					ctx.fillRect(0, 0, (w / 2) * e, h);
					ctx.fillRect(w - (w / 2) * e, 0, (w / 2) * e, h);
				} else {
					ctx.fillRect(0, 0, w, (h / 2) * e);
					ctx.fillRect(0, h - (h / 2) * e, w, (h / 2) * e);
				}
			}),
	});
}

// ------------------------------------------------------------------ shapes
function polygonPath(ctx: MaskCtx, cx: number, cy: number, r: number, points: Array<[number, number]>, rot = 0) {
	ctx.beginPath();
	points.forEach(([x, y], i) => {
		const px = x * Math.cos(rot) - y * Math.sin(rot);
		const py = x * Math.sin(rot) + y * Math.cos(rot);
		if (i === 0) ctx.moveTo(cx + px * r, cy + py * r);
		else ctx.lineTo(cx + px * r, cy + py * r);
	});
	ctx.closePath();
}
function starPoints(n: number, inner: number): Array<[number, number]> {
	const pts: Array<[number, number]> = [];
	for (let i = 0; i < n * 2; i++) {
		const a = -Math.PI / 2 + (i * Math.PI) / n;
		const r = i % 2 === 0 ? 1 : inner;
		pts.push([Math.cos(a) * r, Math.sin(a) * r]);
	}
	return pts;
}
function regular(n: number, start = -Math.PI / 2): Array<[number, number]> {
	return Array.from({ length: n }, (_, i) => {
		const a = start + (i * 2 * Math.PI) / n;
		return [Math.cos(a), Math.sin(a)] as [number, number];
	});
}
interface ShapeDef {
	id: string;
	name: string;
	ar: string;
	draw: (ctx: MaskCtx, cx: number, cy: number, r: number, t: number) => void;
	/** Radius that covers the whole frame, in frame diagonals (thin shapes need more). */
	reach?: number;
}
const SHAPES: ShapeDef[] = [
	{ id: "star-6", name: "Six-point star", ar: "نجمة سداسية", draw: (ctx, cx, cy, r, t) => polygonPath(ctx, cx, cy, r, starPoints(6, 0.55), t * 0.6) },
	{ id: "star-12", name: "Twelve-point star", ar: "نجمة", draw: (ctx, cx, cy, r, t) => polygonPath(ctx, cx, cy, r, starPoints(12, 0.75), t * 0.4) },
	{ id: "cross-x", name: "X cross", ar: "علامة X", reach: 1.5, draw: (ctx, cx, cy, r) => polygonPath(ctx, cx, cy, r, [[0, -0.3], [0.7, -1], [1, -0.7], [0.3, 0], [1, 0.7], [0.7, 1], [0, 0.3], [-0.7, 1], [-1, 0.7], [-0.3, 0], [-1, -0.7], [-0.7, -1]]) },
	{ id: "triangle-down", name: "Triangle down", ar: "مثلث مقلوب", draw: (ctx, cx, cy, r) => polygonPath(ctx, cx, cy, r, regular(3, Math.PI / 2)) },
	{ id: "rhombus", name: "Wide diamond", ar: "معين عريض", draw: (ctx, cx, cy, r) => polygonPath(ctx, cx, cy, r, [[0, -0.7], [1.3, 0], [0, 0.7], [-1.3, 0]]) },
	{ id: "squircle", name: "Rounded square", ar: "مربع دائري الحواف", draw: (ctx, cx, cy, r) => {
		ctx.beginPath();
		const s = r * 0.85;
		ctx.roundRect(cx - s, cy - s, s * 2, s * 2, s * 0.45);
	} },
	{ id: "ellipse", name: "Wide oval", ar: "بيضاوي عريض", draw: (ctx, cx, cy, r) => {
		ctx.beginPath();
		ctx.ellipse(cx, cy, r * 1.35, r * 0.75, 0, 0, Math.PI * 2);
	} },
	{ id: "lens", name: "Eye", ar: "عين", draw: (ctx, cx, cy, r) => {
		ctx.beginPath();
		ctx.moveTo(cx - r * 1.4, cy);
		ctx.quadraticCurveTo(cx, cy - r * 1.4, cx + r * 1.4, cy);
		ctx.quadraticCurveTo(cx, cy + r * 1.4, cx - r * 1.4, cy);
	} },
	{ id: "flower-8", name: "Daisy", ar: "زهرة", draw: (ctx, cx, cy, r, t) => {
		ctx.beginPath();
		for (let i = 0; i <= 160; i++) {
			const a = (i / 160) * Math.PI * 2;
			const rr = r * (0.8 + 0.2 * Math.cos(8 * (a + t * 0.5)));
			if (i === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
			else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
		}
	} },
	{ id: "gear", name: "Gear", ar: "ترس", draw: (ctx, cx, cy, r, t) => {
		ctx.beginPath();
		for (let i = 0; i <= 240; i++) {
			const a = (i / 240) * Math.PI * 2;
			const rr = r * (Math.cos(10 * (a + t)) > 0.2 ? 1 : 0.82);
			if (i === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
			else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
		}
	} },
	{ id: "moon", name: "Crescent", ar: "هلال", draw: (ctx, cx, cy, r, t) => {
		// The shadow slides off as the moon grows, so it ends full and covers the frame.
		const shadow = r * 0.85;
		const away = r * (0.45 + (1.4 * t) / Math.PI);
		ctx.beginPath();
		if (away >= r + shadow) {
			ctx.arc(cx, cy, r, 0, Math.PI * 2);
			return;
		}
		const a = Math.acos((r * r + away * away - shadow * shadow) / (2 * r * away));
		const b = Math.acos((away * away + shadow * shadow - r * r) / (2 * away * shadow));
		ctx.arc(cx, cy, r, a, Math.PI * 2 - a, false);
		ctx.arc(cx + away, cy, shadow, Math.PI + b, Math.PI - b, true);
	} },
	{ id: "bolt", name: "Lightning", ar: "برق", reach: 4.4, draw: (ctx, cx, cy, r) => polygonPath(ctx, cx, cy, r, [[0.1, -1], [-0.55, 0.12], [-0.05, 0.12], [-0.25, 1], [0.55, -0.2], [0.05, -0.2], [0.35, -1]]) },
];
/** The shape at e (0..1) of its way to covering the frame. */
function drawShape({ draw, reach = 0.85 }: ShapeDef, ctx: MaskCtx, w: number, h: number, e: number): void {
	draw(ctx, w / 2, h / 2, Math.hypot(w, h) * (0.85 * e + (reach - 0.85) * e ** 4), e * Math.PI);
}
for (const shape of SHAPES) {
	add({
		id: `x-shape-${shape.id}`,
		name: `${shape.name} reveal`,
		group: "shape",
		keywords: ["shape", "reveal", "iris", shape.name.toLowerCase(), shape.ar],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`shape-${shape.id}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				drawShape(shape, ctx, w, h, e);
				ctx.fill();
			}),
	});
	add({
		id: `x-shape-${shape.id}-close`,
		name: `${shape.name} close`,
		group: "shape",
		keywords: ["shape", "close", "iris out", shape.name.toLowerCase(), shape.ar],
		// Shrinks the old clip away to black, then opens the new one.
		outgoing: (p) => {
			if (p >= 0.5) return { opacity: 0 };
			const q = 1 - p * 2;
			return reveal(`shape-close-out-${shape.id}`, q, (ctx, w, h) => {
				const e = easeInOut(q);
				drawShape(shape, ctx, w, h, e);
				ctx.fill();
			});
		},
		incoming: (p) => {
			if (p < 0.5) return { opacity: 0 };
			const q = (p - 0.5) * 2;
			return reveal(`shape-close-in-${shape.id}`, q, (ctx, w, h) => {
				const e = easeInOut(q);
				drawShape(shape, ctx, w, h, e);
				ctx.fill();
			});
		},
	});
}
for (const segments of [2, 3, 4, 6]) {
	add({
		id: `x-fan-${segments}`,
		name: `Fan wipe ×${segments}`,
		group: "shape",
		keywords: ["fan", "clock", "radial", "segments", "wipe"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`fan-${segments}`, p, (ctx, w, h) => {
				const e = easeInOut(p);
				const r = Math.hypot(w, h);
				const slice = (Math.PI * 2) / segments;
				for (let i = 0; i < segments; i++) {
					const a0 = -Math.PI / 2 + i * slice;
					ctx.beginPath();
					ctx.moveTo(w / 2, h / 2);
					ctx.arc(w / 2, h / 2, r, a0, a0 + slice * e);
					ctx.closePath();
					ctx.fill();
				}
			}),
	});
}
for (const count of [6, 14, 30]) {
	add({
		id: `x-bubbles-${count}`,
		name: `Bubbles ×${count}`,
		group: "shape",
		keywords: ["bubbles", "circles", "dots", "random", "pop"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`bubbles-${count}`, p, (ctx, w, h) => {
				const maxR = (Math.hypot(w, h) / Math.sqrt(count)) * 1.25;
				// One after the other, evenly, so few big bubbles don't all come at once.
				for (let i = 0; i < count; i++) {
					const delay = (i / count) * 0.6;
					const e = easeOut(clamp01((p - delay) / 0.5));
					if (e <= 0) continue;
					ctx.beginPath();
					ctx.arc(hash(i * 3 + 1) * w, hash(i * 7 + 2) * h, maxR * e, 0, Math.PI * 2);
					ctx.fill();
				}
				// Make sure the frame is filled by the end.
				if (p > 0.85) {
					ctx.globalAlpha = (p - 0.85) / 0.15;
					ctx.fillRect(0, 0, w, h);
					ctx.globalAlpha = 1;
				}
			}),
	});
}
for (const size of [6, 10, 16]) {
	add({
		id: `x-dots-grid-${size}`,
		name: `Dot grid ×${size}`,
		group: "shape",
		keywords: ["dots", "grid", "circles", "halftone"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`dots-grid-${size}`, p, (ctx, w, h) => {
				const rows = Math.max(2, Math.round((size * h) / w));
				const cw = w / size;
				const ch = h / rows;
				const r = Math.hypot(cw, ch) * 0.72;
				for (let y = 0; y < rows; y++) {
					for (let x = 0; x < size; x++) {
						const dist = Math.hypot(x - (size - 1) / 2, (y - (rows - 1) / 2) * (ch / cw)) / (size / 2);
						const e = easeOut(clamp01((p - dist * 0.45) / 0.55));
						if (e <= 0) continue;
						ctx.beginPath();
						ctx.arc((x + 0.5) * cw, (y + 0.5) * ch, r * e, 0, Math.PI * 2);
						ctx.fill();
					}
				}
			}),
	});
}
for (const size of [8, 14]) {
	add({
		id: `x-triangles-${size}`,
		name: `Triangle mosaic ×${size}`,
		group: "shape",
		keywords: ["triangles", "mosaic", "random", "geometric"],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`triangles-${size}`, p, (ctx, w, h) => {
				const rows = Math.max(2, Math.round((size * h) / w));
				const cw = w / size;
				const ch = h / rows;
				for (let y = 0; y < rows; y++) {
					for (let x = 0; x < size; x++) {
						for (const half of [0, 1]) {
							if (hash(x * 17 + y * 29 + half * 3 + size) * 0.85 > p) continue;
							ctx.beginPath();
							if (half === 0) {
								ctx.moveTo(x * cw - 1, y * ch - 1);
								ctx.lineTo((x + 1) * cw + 1, y * ch - 1);
								ctx.lineTo(x * cw - 1, (y + 1) * ch + 1);
							} else {
								ctx.moveTo((x + 1) * cw + 1, y * ch - 1);
								ctx.lineTo((x + 1) * cw + 1, (y + 1) * ch + 1);
								ctx.lineTo(x * cw - 1, (y + 1) * ch + 1);
							}
							ctx.closePath();
							ctx.fill();
						}
					}
				}
			}),
	});
}
const SOFT_IRIS: Array<[string, string, string, number, number]> = [
	["centre", "centre", "وسط", 0.5, 0.5],
	["top-left", "top left", "أعلى يسار", 0, 0],
	["top-right", "top right", "أعلى يمين", 1, 0],
	["bottom-left", "bottom left", "أسفل يسار", 0, 1],
	["bottom-right", "bottom right", "أسفل يمين", 1, 1],
];
for (const [id, name, ar, fx, fy] of SOFT_IRIS) {
	add({
		id: `x-soft-iris-${id}`,
		name: `Soft circle from ${name}`,
		group: "shape",
		keywords: ["circle", "soft", "iris", "feather", name, ar],
		outgoing: () => NONE,
		incoming: (p) =>
			reveal(`soft-iris-${id}`, p, (ctx, w, h) => {
				const cx = fx * w;
				const cy = fy * h;
				const far = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy));
				const r = (far * 1.3 + 1) * easeInOut(p);
				const g = ctx.createRadialGradient(cx, cy, Math.max(0, r * 0.7), cx, cy, Math.max(1, r));
				g.addColorStop(0, "#fff");
				g.addColorStop(1, "rgba(255,255,255,0)");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, w, h);
			}),
	});
}

export const EXTRA_TRANSITIONS: TransitionDefinition[] = out;
