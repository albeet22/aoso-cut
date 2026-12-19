// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Ready-made project templates. A template is a plan: which of the user's
 * photos/videos go where, for how long, with which transitions, effects,
 * texts and sounds. The plan is pure data (tested); ./apply.ts turns it into
 * timeline clips.
 */
import type { ClipFx } from "@/fx/definitions";
import type { ClipMotion } from "@/motion/definitions";
import { MORE_TEMPLATES } from "./more-definitions";
import { EXTRA_TEMPLATES } from "./extra-definitions";
import { SEE_THROUGH_TEMPLATES } from "./see-through-definitions";

export interface TemplateClip {
	/** Which picked media (0-based, wraps around). */
	media: number;
	seconds: number;
	transition?: { type: string; duration: number };
	motion?: ClipMotion;
	fx?: Array<Omit<ClipFx, "id">>;
	/** The clip shows only inside these letters ("video through text"). */
	textMask?: TemplateTextMask;
}

export interface TemplateTextMask {
	content: string;
	fontFamily: string;
	fontWeight?: "normal" | "bold";
	/** Letter height as a share of the canvas height. */
	size: number;
	/** A thin outline around the letters, if any. */
	outline?: string;
}

/**
 * A frosted-glass panel: the clip under it, blurred, seen through a
 * see-through rounded card. Sizes are shares of the canvas; x and y are the
 * panel's centre (0.5, 0.5 = the middle).
 */
export interface TemplateGlass {
	start: number;
	seconds: number;
	x: number;
	y: number;
	width: number;
	height: number;
	/** Blur strength (the Blur effect's intensity, 0-100). */
	blur: number;
	/** The card's colour over the blur, with alpha (#rrggbbaa). */
	tint: string;
	/** Its edge line (#rrggbbaa), if any. */
	border?: string;
	/** Corner rounding, 0-50. */
	radius: number;
}

export interface TemplateText {
	/** A text preset id from @/text/presets. */
	preset: string;
	content: string;
	start: number;
	seconds: number;
	/** Vertical place on screen, 0 = top, 1 = bottom. */
	y?: number;
	motion?: ClipMotion;
}

export interface TemplateSound {
	/** A built-in sound id from @/sfx/library. */
	id: string;
	start: number;
}

export interface TemplatePlan {
	canvas: { width: number; height: number };
	clips: TemplateClip[];
	texts: TemplateText[];
	sounds: TemplateSound[];
	/** Glass panels over the main clips (the clip under each is blurred inside it). */
	glass?: TemplateGlass[];
	/** The project's background colour, seen around masked clips. */
	background?: string;
}

export interface ProjectTemplate {
	id: string;
	name: string;
	hint: string;
	/** Photos/videos it uses: at least `min`, at most `max`. */
	min: number;
	max: number;
	build: (mediaCount: number, canvas?: { width: number; height: number }) => TemplatePlan;
	/** Uses the project's own canvas (any shape) instead of setting one. */
	anyShape?: boolean;
	/** Words for search beyond the name and hint. */
	keywords?: string[];
}

const LANDSCAPE = { width: 1920, height: 1080 };
const PORTRAIT = { width: 1080, height: 1920 };

const fx = (type: string, amount: number): Omit<ClipFx, "id"> => ({ type, amount, enabled: true });
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
	...SEE_THROUGH_TEMPLATES,
	{
		id: "slideshow",
		name: "Photo slideshow",
		hint: "Soft zooms and dissolves, title and ending",
		min: 2,
		max: 20,
		build: (count) => {
			const n = clamp(count, 2, 20);
			const each = 3;
			const clips: TemplateClip[] = Array.from({ length: n }, (_, i) => ({
				media: i,
				seconds: each,
				transition: i > 0 ? { type: i % 3 === 0 ? "zoom-in" : "dissolve", duration: 0.8 } : undefined,
				motion: { loop: { type: i % 2 ? "loop-pan" : "loop-zoom-slow", speed: 1 } },
			}));
			const total = n * each;
			return {
				canvas: LANDSCAPE,
				clips,
				texts: [
					{ preset: "elegant", content: "Our Memories", start: 0.3, seconds: 2.6, y: 0.78, motion: { in: { type: "in-fade", duration: 0.8 }, out: { type: "out-fade", duration: 0.6 } } },
					{ preset: "elegant", content: "Thank you for watching", start: total - 2.5, seconds: 2.4, y: 0.5, motion: { in: { type: "in-fade", duration: 0.8 } } },
				],
				sounds: [],
			};
		},
	},
	{
		id: "reels-cuts",
		name: "Reels quick cuts",
		hint: "9:16, fast cuts with punchy zooms",
		min: 3,
		max: 12,
		build: (count) => {
			const n = clamp(count, 3, 12);
			const clips: TemplateClip[] = Array.from({ length: n }, (_, i) => ({
				media: i,
				seconds: 1.1,
				transition: i > 0 ? { type: i % 2 ? "zoom-punch" : "whip-pan", duration: 0.35 } : undefined,
				motion: { loop: { type: "loop-zoom-slow", speed: 2 } },
			}));
			return {
				canvas: PORTRAIT,
				clips,
				texts: [
					{ preset: "yellow-punch", content: "WATCH THIS", start: 0, seconds: 1.6, y: 0.2, motion: { in: { type: "in-pop", duration: 0.35 } } },
					{ preset: "bold-outline", content: "FOLLOW FOR MORE", start: n * 1.1 - 1.4, seconds: 1.4, y: 0.75, motion: { in: { type: "in-pop", duration: 0.3 } } },
				],
				sounds: [
					{ id: "riser", start: 0 },
					...Array.from({ length: n - 1 }, (_, i) => ({ id: "swipe", start: (i + 1) * 1.1 - 0.18 })),
				],
			};
		},
	},
	{
		id: "youtube-intro",
		name: "YouTube intro",
		hint: "Glitchy, energetic opening with your channel name",
		min: 3,
		max: 3,
		build: () => ({
			canvas: LANDSCAPE,
			clips: [0, 1, 2].map((i) => ({
				media: i,
				seconds: 1.4,
				transition: i > 0 ? { type: "glitch", duration: 0.4 } : undefined,
				fx: i === 2 ? [fx("rgb-split", 0.35)] : undefined,
			})),
			texts: [
				{ preset: "neon-green", content: "MY CHANNEL", start: 1.4, seconds: 2.8, y: 0.5, motion: { in: { type: "in-zoom-out", duration: 0.4 }, loop: { type: "loop-flicker", speed: 0.6 } } },
				{ preset: "bold-outline", content: "SUBSCRIBE", start: 3.2, seconds: 1, y: 0.8, motion: { in: { type: "in-pop", duration: 0.3 } } },
			],
			sounds: [
				{ id: "whoosh", start: 1.2 },
				{ id: "glitch", start: 2.6 },
				{ id: "boom", start: 1.4 },
			],
		}),
	},
	{
		id: "travel",
		name: "Travel memories",
		hint: "Cinematic bars, film grain and calm titles",
		min: 3,
		max: 12,
		build: (count) => {
			const n = clamp(count, 3, 12);
			const each = 3.5;
			return {
				canvas: LANDSCAPE,
				clips: Array.from({ length: n }, (_, i) => ({
					media: i,
					seconds: each,
					transition: i > 0 ? { type: i % 2 ? "dissolve" : "light-flash", duration: 1 } : undefined,
					motion: { loop: { type: "loop-zoom-slow", speed: 0.7 } },
					fx: [fx("cinema-bars", 0.6), fx("film-grain", 0.35)],
				})),
				texts: [
					{ preset: "cinematic", content: "THE JOURNEY", start: 0.5, seconds: 3, y: 0.5, motion: { in: { type: "in-fade", duration: 1 }, out: { type: "out-fade", duration: 0.8 } } },
				],
				sounds: [{ id: "reverse-swell", start: 0 }],
			};
		},
	},
	{
		id: "before-after",
		name: "Before / After",
		hint: "Two clips one after the other with labels and a flash",
		min: 2,
		max: 2,
		build: () => ({
			canvas: LANDSCAPE,
			clips: [
				{ media: 0, seconds: 3 },
				{ media: 1, seconds: 3, transition: { type: "flash-zoom", duration: 0.5 } },
			],
			texts: [
				{ preset: "caption-box", content: "BEFORE", start: 0, seconds: 3, y: 0.12 },
				{ preset: "caption-box", content: "AFTER", start: 3, seconds: 3, y: 0.12 },
			],
			sounds: [{ id: "whoosh", start: 2.65 }],
		}),
	},
	{
		id: "eid",
		name: "تهنئة عيد",
		hint: "Gold Arabic greeting over your photos",
		min: 1,
		max: 6,
		build: (count) => {
			const n = clamp(count, 1, 6);
			const each = 2.5;
			return {
				canvas: PORTRAIT,
				clips: Array.from({ length: n }, (_, i) => ({
					media: i,
					seconds: each,
					transition: i > 0 ? { type: "dissolve", duration: 0.8 } : undefined,
					motion: { loop: { type: "loop-zoom-slow", speed: 1 } },
					fx: [fx("sparkles", 0.5)],
				})),
				texts: [
					{ preset: "ar-gold-3d", content: "عيد مبارك", start: 0.2, seconds: n * each - 0.2, y: 0.3, motion: { in: { type: "in-pop", duration: 0.6 } } },
					{ preset: "ar-caption", content: "كل عام وأنتم بخير", start: 1, seconds: n * each - 1, y: 0.75, motion: { in: { type: "in-fade", duration: 0.8 } } },
				],
				sounds: [{ id: "sparkle", start: 0.1 }],
			};
		},
	},
	...MORE_TEMPLATES,
	...EXTRA_TEMPLATES,
];

export function getTemplate(id: string): ProjectTemplate | null {
	return PROJECT_TEMPLATES.find((t) => t.id === id) ?? null;
}

/** Total length of a plan in seconds (clips run back to back). */
export function planDuration(plan: TemplatePlan): number {
	return plan.clips.reduce((sum, clip) => sum + clip.seconds, 0);
}
