// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Clip animations ("motion"): In, Out and Loop presets that any visual clip
 * (video, image, sticker, shape, text) can carry.
 *
 * Each preset returns a TransitionFrame, the same description of offset,
 * scale, rotation, opacity and blur that transitions use, so the renderer
 * applies both through one code path.
 */
import type { TransitionFrame } from "@/transitions/definitions";
import { SPACE_ENTERS, SPACE_LOOPS } from "./space-presets";

export type MotionKind = "in" | "out" | "loop";

export interface MotionPreset {
	id: string;
	name: string;
	kind: MotionKind;
	keywords: string[];
	/**
	 * In/Out: p runs 0 -> 1 across the animation (for Out, 1 = fully gone).
	 * Loop: `t` is seconds since the clip started, `speed` a multiplier.
	 */
	frame: (p: number, t: number, speed: number) => TransitionFrame;
}

export interface MotionSlot {
	type: string;
	/** In/Out length in seconds. */
	duration?: number;
	/** Loop speed multiplier. */
	speed?: number;
}

export interface ClipMotion {
	in?: MotionSlot;
	out?: MotionSlot;
	loop?: MotionSlot;
	/** Set by the preview scene only: show the clip whole on its first frame while paused. */
	previewHoldStart?: boolean;
}

export const DEFAULT_MOTION_DURATION = 0.5;
export const MIN_MOTION_DURATION = 0.1;
export const MAX_MOTION_DURATION = 3;
export const DEFAULT_LOOP_SPEED = 1;

// ------------------------------------------------------------------ easing
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInCubic = (t: number) => t * t * t;
const easeOutBack = (t: number, s = 1.70158) =>
	1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
const easeOutElastic = (t: number) => {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	return 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * 2 * Math.PI) / 3) + 1;
};
const easeOutBounce = (t: number) => {
	const n1 = 7.5625;
	const d1 = 2.75;
	if (t < 1 / d1) return n1 * t * t;
	if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
	if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
	return n1 * (t -= 2.625 / d1) * t + 0.984375;
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Cheap deterministic noise in [-1, 1] for shake-style loops. */
function noise(seed: number): number {
	const s = Math.sin(seed * 12.9898) * 43758.5453;
	return (s - Math.floor(s)) * 2 - 1;
}

// ---------------------------------------------------------------- builders
/**
 * Every In preset is written as "how the clip looks while arriving" with
 * e = eased progress (0 = start, 1 = settled). The matching Out preset is
 * the same motion played backwards.
 */
interface Enter {
	id: string;
	name: string;
	keywords: string[];
	at: (p: number) => TransitionFrame;
}

const SLIDE = 0.35; // fraction of the frame a slide travels

const ENTERS: Enter[] = [
	{
		id: "fade",
		name: "Fade",
		keywords: ["fade", "opacity", "appear"],
		at: (p) => ({ opacity: easeOutCubic(p) }),
	},
	{
		id: "zoom-in",
		name: "Zoom in",
		keywords: ["zoom", "grow", "scale"],
		at: (p) => {
			const e = easeOutCubic(p);
			return { scale: lerp(0.4, 1, e), opacity: clamp01(p * 2.5) };
		},
	},
	{
		id: "zoom-out",
		name: "Zoom out",
		keywords: ["zoom", "shrink", "scale"],
		at: (p) => {
			const e = easeOutCubic(p);
			return { scale: lerp(1.7, 1, e), opacity: clamp01(p * 2.5) };
		},
	},
	{
		id: "pop",
		name: "Pop",
		keywords: ["pop", "bounce", "scale", "spring"],
		at: (p) => ({ scale: Math.max(0, easeOutBack(clamp01(p), 2.6)), opacity: clamp01(p * 4) }),
	},
	{
		id: "elastic",
		name: "Elastic",
		keywords: ["elastic", "spring", "wobble", "jelly"],
		at: (p) => ({ scale: Math.max(0, easeOutElastic(p)), opacity: clamp01(p * 4) }),
	},
	{
		id: "slide-left",
		name: "Slide from right",
		keywords: ["slide", "left", "move"],
		at: (p) => ({ dx: (1 - easeOutCubic(p)) * SLIDE, opacity: clamp01(p * 3) }),
	},
	{
		id: "slide-right",
		name: "Slide from left",
		keywords: ["slide", "right", "move"],
		at: (p) => ({ dx: -(1 - easeOutCubic(p)) * SLIDE, opacity: clamp01(p * 3) }),
	},
	{
		id: "slide-up",
		name: "Slide up",
		keywords: ["slide", "up", "rise"],
		at: (p) => ({ dy: (1 - easeOutCubic(p)) * SLIDE, opacity: clamp01(p * 3) }),
	},
	{
		id: "slide-down",
		name: "Slide down",
		keywords: ["slide", "down", "drop"],
		at: (p) => ({ dy: -(1 - easeOutCubic(p)) * SLIDE, opacity: clamp01(p * 3) }),
	},
	{
		id: "rise",
		name: "Rise",
		keywords: ["rise", "up", "soft", "fade"],
		at: (p) => ({ dy: (1 - easeOutCubic(p)) * 0.06, opacity: easeOutCubic(p) }),
	},
	{
		id: "drop-bounce",
		name: "Drop & bounce",
		keywords: ["bounce", "drop", "fall"],
		at: (p) => ({ dy: -(1 - easeOutBounce(p)) * 0.5, opacity: clamp01(p * 5) }),
	},
	{
		id: "spin",
		name: "Spin",
		keywords: ["spin", "rotate", "turn"],
		at: (p) => {
			const e = easeOutCubic(p);
			return { rotate: (1 - e) * -360, scale: lerp(0.2, 1, e), opacity: clamp01(p * 3) };
		},
	},
	{
		id: "swing",
		name: "Swing",
		keywords: ["swing", "rotate", "pendulum"],
		at: (p) => ({
			rotate: 28 * (1 - p) * Math.cos(p * Math.PI * 3.5),
			opacity: clamp01(p * 4),
		}),
	},
	{
		id: "flip",
		name: "Flip",
		keywords: ["flip", "turn", "card"],
		at: (p) => ({ scaleX: Math.max(0.001, easeOutBack(p, 1.4)), opacity: clamp01(p * 3) }),
	},
	{
		id: "stretch",
		name: "Stretch",
		keywords: ["stretch", "squash", "jelly"],
		at: (p) => {
			const e = easeOutElastic(p);
			return { scaleX: lerp(1.8, 1, e), scaleY: lerp(0.2, 1, e), opacity: clamp01(p * 4) };
		},
	},
	{
		id: "dream",
		name: "Dreamy",
		keywords: ["dream", "soft", "blur", "lyrics", "rise"],
		at: (p) => {
			const e = easeOutCubic(p);
			const b = (1 - e) * 24;
			return { blurX: b, blurY: b, opacity: e, dy: (1 - e) * 0.03, scale: lerp(1.05, 1, e) };
		},
	},
	{
		id: "focus",
		name: "Focus",
		keywords: ["focus", "blur", "sharpen", "lens"],
		at: (p) => {
			const e = easeOutCubic(p);
			const b = (1 - e) * 18;
			return { blurX: b, blurY: b, opacity: clamp01(p * 1.5), scale: lerp(0.92, 1, e) };
		},
	},
	{
		id: "drift",
		name: "Drift in",
		keywords: ["drift", "float", "soft", "side"],
		at: (p) => {
			const e = easeOutCubic(p);
			const b = (1 - e) * 12;
			return { dx: (1 - e) * 0.08, blurX: b, blurY: b, opacity: e };
		},
	},
	{
		id: "glide-up",
		name: "Glide up",
		keywords: ["glide", "up", "smooth", "rise"],
		at: (p) => {
			const e = easeOutCubic(p);
			return { dy: (1 - e) * 0.12, opacity: e };
		},
	},
	{
		id: "unfold",
		name: "Unfold",
		keywords: ["unfold", "open", "vertical"],
		at: (p) => ({ scaleY: Math.max(0.001, easeOutBack(p, 1.2)), opacity: clamp01(p * 3) }),
	},
	{
		id: "tilt",
		name: "Tilt in",
		keywords: ["tilt", "rotate", "angle"],
		at: (p) => {
			const e = easeOutCubic(p);
			return { rotate: (1 - e) * -10, scale: lerp(0.9, 1, e), opacity: e };
		},
	},
	{
		id: "squeeze",
		name: "Squeeze",
		keywords: ["squeeze", "squash", "stretch", "jelly"],
		at: (p) => {
			const e = easeOutElastic(p);
			return { scaleX: lerp(1.6, 1, e), scaleY: lerp(0.6, 1, e), opacity: clamp01(p * 4) };
		},
	},
	{
		id: "whip",
		name: "Whip",
		keywords: ["whip", "fast", "motion blur", "swipe"],
		at: (p) => {
			const e = easeOutCubic(p);
			return { dx: (1 - e) * 0.5, blurX: (1 - e) * 40, opacity: clamp01(p * 3) };
		},
	},
	{
		id: "zoom-blur",
		name: "Zoom blur",
		keywords: ["zoom", "blur", "punch", "impact"],
		at: (p) => {
			const e = easeOutCubic(p);
			const b = (1 - e) * 20;
			return { scale: lerp(1.6, 1, e), blurX: b, blurY: b, opacity: clamp01(p * 2) };
		},
	},
	{
		id: "blur",
		name: "Blur",
		keywords: ["blur", "focus", "soft"],
		at: (p) => {
			const e = easeOutCubic(p);
			const b = (1 - e) * 30;
			return { blurX: b, blurY: b, opacity: clamp01(p * 2), scale: lerp(1.08, 1, e) };
		},
	},
	{
		id: "wipe-right",
		name: "Wipe",
		keywords: ["wipe", "reveal", "mask"],
		at: (p) => {
			const e = easeOutCubic(p);
			const key = Math.round(e * 1000) / 1000;
			return {
				mask: {
					key: `motion-wipe:${key}`,
					draw: (ctx, w, h) => {
						ctx.fillStyle = "#fff";
						ctx.fillRect(0, 0, w * key, h);
					},
				},
			};
		},
	},
	{
		id: "iris",
		name: "Circle reveal",
		keywords: ["circle", "iris", "reveal", "mask"],
		at: (p) => {
			const e = easeOutCubic(p);
			const key = Math.round(e * 1000) / 1000;
			return {
				mask: {
					key: `motion-iris:${key}`,
					draw: (ctx, w, h) => {
						ctx.fillStyle = "#fff";
						ctx.beginPath();
						ctx.arc(w / 2, h / 2, (Math.hypot(w, h) / 2) * key, 0, Math.PI * 2);
						ctx.fill();
					},
				},
			};
		},
	},
];

ENTERS.push(...SPACE_ENTERS);

const OUT_NAMES: Record<string, string> = {
	"3d-stand-up": "Lie down",
	"3d-fly": "Fly away",
	"3d-side": "To the side",
	"slide-left": "Slide to left",
	"slide-right": "Slide to right",
	"slide-up": "Slide up",
	"slide-down": "Slide down",
	rise: "Sink",
	"drop-bounce": "Fall",
	drift: "Drift out",
	tilt: "Tilt out",
};
const OUT_MIRROR: Record<string, string> = {
	// Out of "slide from right" should keep travelling left, etc.
	"slide-left": "slide-right",
	"slide-right": "slide-left",
	"slide-up": "slide-down",
	"slide-down": "slide-up",
};

const IN_PRESETS: MotionPreset[] = ENTERS.map((enter) => ({
	id: `in-${enter.id}`,
	name: enter.name,
	kind: "in",
	keywords: enter.keywords,
	frame: (p) => enter.at(clamp01(p)),
}));

const OUT_PRESETS: MotionPreset[] = ENTERS.map((enter) => {
	// An exit is the opposite entrance played backwards: "slide to left"
	// leaves the way "slide from left" arrived.
	const source = ENTERS.find((e) => e.id === (OUT_MIRROR[enter.id] ?? enter.id)) ?? enter;
	return {
		id: `out-${enter.id}`,
		name: OUT_NAMES[enter.id] ?? enter.name,
		kind: "out",
		keywords: enter.keywords,
		frame: (p) => {
			// Play the entrance backwards with a faster start (ease in).
			return source.at(1 - clamp01(easeInCubic(p) * 0.35 + p * 0.65));
		},
	};
});

const LOOP_PRESETS: MotionPreset[] = [
	{
		id: "loop-pulse",
		name: "Pulse",
		kind: "loop",
		keywords: ["pulse", "breathe", "beat", "scale"],
		frame: (_p, t, s) => ({ scale: 1 + 0.06 * Math.sin(t * s * Math.PI * 2) }),
	},
	{
		id: "loop-heartbeat",
		name: "Heartbeat",
		keywords: ["heart", "beat", "pulse", "love"],
		kind: "loop",
		frame: (_p, t, s) => {
			const c = (t * s * 1.1) % 1;
			const beat = Math.exp(-(((c - 0.1) / 0.05) ** 2)) + 0.6 * Math.exp(-(((c - 0.3) / 0.05) ** 2));
			return { scale: 1 + 0.12 * beat };
		},
	},
	{
		id: "loop-float",
		name: "Float",
		kind: "loop",
		keywords: ["float", "hover", "bob", "up down"],
		frame: (_p, t, s) => ({ dy: 0.015 * Math.sin(t * s * Math.PI * 1.2) }),
	},
	{
		id: "loop-wobble",
		name: "Wobble",
		kind: "loop",
		keywords: ["wobble", "rock", "tilt"],
		frame: (_p, t, s) => ({ rotate: 6 * Math.sin(t * s * Math.PI * 2) }),
	},
	{
		id: "loop-swing",
		name: "Swing",
		kind: "loop",
		keywords: ["swing", "pendulum", "sway"],
		frame: (_p, t, s) => ({
			rotate: 12 * Math.sin(t * s * Math.PI * 1.4),
			dx: 0.01 * Math.sin(t * s * Math.PI * 1.4),
		}),
	},
	{
		id: "loop-shake",
		name: "Shake",
		kind: "loop",
		keywords: ["shake", "vibrate", "earthquake", "jitter"],
		frame: (_p, t, s) => {
			const step = Math.floor(t * 24 * s);
			return { dx: 0.008 * noise(step), dy: 0.008 * noise(step + 77), rotate: 1.5 * noise(step + 13) };
		},
	},
	{
		id: "loop-jelly",
		name: "Jelly",
		kind: "loop",
		keywords: ["jelly", "squash", "stretch", "bounce"],
		frame: (_p, t, s) => {
			const w = Math.sin(t * s * Math.PI * 2.4);
			return { scaleX: 1 + 0.07 * w, scaleY: 1 - 0.07 * w };
		},
	},
	{
		id: "loop-spin",
		name: "Spin",
		kind: "loop",
		keywords: ["spin", "rotate", "turn", "wheel"],
		frame: (_p, t, s) => ({ rotate: (t * s * 90) % 360 }),
	},
	{
		id: "loop-flicker",
		name: "Flicker",
		kind: "loop",
		keywords: ["flicker", "blink", "neon", "light"],
		frame: (_p, t, s) => {
			const step = Math.floor(t * 14 * s);
			return { opacity: noise(step) > 0.75 ? 0.35 : 1 };
		},
	},
	{
		id: "loop-bounce",
		name: "Bounce",
		kind: "loop",
		keywords: ["bounce", "jump", "hop"],
		frame: (_p, t, s) => {
			const c = (t * s * 1.3) % 1;
			const h = Math.abs(Math.sin(c * Math.PI));
			return { dy: -0.04 * h, scaleY: 1 - 0.05 * (1 - h), scaleX: 1 + 0.03 * (1 - h) };
		},
	},
	{
		id: "loop-drift",
		name: "Dreamy drift",
		kind: "loop",
		keywords: ["drift", "dream", "float", "lyrics", "soft"],
		frame: (_p, t, s) => ({
			dx: 0.012 * Math.sin(t * s * 0.6),
			dy: 0.008 * Math.cos(t * s * 0.45),
			rotate: 1.2 * Math.sin(t * s * 0.35),
		}),
	},
	{
		id: "loop-breathe",
		name: "Breathe",
		kind: "loop",
		keywords: ["breathe", "calm", "soft", "pulse"],
		frame: (_p, t, s) => ({ scale: 1 + 0.03 * Math.sin(t * s * 1.6), opacity: 0.92 + 0.08 * Math.sin(t * s * 1.6) }),
	},
	{
		id: "loop-sway",
		name: "Sway",
		kind: "loop",
		keywords: ["sway", "gentle", "rock", "wind"],
		frame: (_p, t, s) => ({ rotate: 3 * Math.sin(t * s * 1.1), dx: 0.006 * Math.sin(t * s * 1.1) }),
	},
	{
		id: "loop-glitch",
		name: "Glitch",
		kind: "loop",
		keywords: ["glitch", "digital", "error", "jump"],
		frame: (_p, t, s) => {
			const tick = Math.floor(t * s * 12);
			const on = noise(tick * 1.7) > 0.7;
			return on ? { dx: 0.02 * noise(tick), blurX: 10, opacity: 0.85 } : {};
		},
	},
	{
		id: "loop-soft-focus",
		name: "Soft focus",
		kind: "loop",
		keywords: ["blur", "focus", "dream", "soft"],
		frame: (_p, t, s) => {
			const b = 3 * (0.5 + 0.5 * Math.sin(t * s * 1.2));
			return { blurX: b, blurY: b };
		},
	},
	{
		id: "loop-zoom-slow",
		name: "Slow zoom",
		kind: "loop",
		keywords: ["ken burns", "zoom", "slow", "push"],
		frame: (_p, t, s) => ({ scale: 1 + Math.min(0.25, 0.025 * t * s) }),
	},
	{
		id: "loop-pan",
		name: "Slow pan",
		kind: "loop",
		keywords: ["ken burns", "pan", "slow", "drift"],
		frame: (_p, t, s) => ({ scale: 1.12, dx: 0.04 * Math.sin(t * s * 0.35) }),
	},
];

LOOP_PRESETS.push(
	...SPACE_LOOPS.map(({ id, name, keywords, at }): MotionPreset => ({
		id: `loop-${id}`,
		name,
		kind: "loop",
		keywords,
		frame: (_p, t, speed) => at(t, speed),
	})),
);

export const MOTION_PRESETS: MotionPreset[] = [...IN_PRESETS, ...OUT_PRESETS, ...LOOP_PRESETS];

const byId = new Map(MOTION_PRESETS.map((preset) => [preset.id, preset]));

export function getMotionPreset(id: string | undefined): MotionPreset | null {
	return id ? (byId.get(id) ?? null) : null;
}

export function presetsOfKind(kind: MotionKind): MotionPreset[] {
	return MOTION_PRESETS.filter((preset) => preset.kind === kind);
}
