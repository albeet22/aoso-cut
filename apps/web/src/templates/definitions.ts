// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Ready-made project templates. A template is a plan: which of the user's
 * photos/videos go where, for how long, with which transitions, effects,
 * texts and sounds, for a frame of any shape and with sample words in Arabic
 * or English. The plan is pure data (tested); ./apply.ts turns it into
 * timeline clips and ./preview.ts plays it on the cards.
 */
import type { ClipFx } from "@/fx/definitions";
import type { ClipMotion } from "@/motion/definitions";
import type { SceneName } from "@/preview-art/scenes";
import { SEE_THROUGH_TEMPLATES } from "./see-through-definitions";
import { THEME_TEMPLATES } from "./themes";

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
	/** Room it has, as a share of the frame's width (nearly all of it). */
	maxWidth?: number;
	maxLines?: number;
}

export interface TemplateSound {
	/** A built-in sound id from @/sfx/library. */
	id: string;
	start: number;
}

export interface TemplatePlan {
	canvas: Canvas;
	clips: TemplateClip[];
	texts: TemplateText[];
	sounds: TemplateSound[];
	/** Glass panels over the main clips (the clip under each is blurred inside it). */
	glass?: TemplateGlass[];
	/** The project's background colour, seen around masked clips. */
	background?: string;
}

export interface Canvas {
	width: number;
	height: number;
}

export interface TemplateOptions {
	/** The frame to fill; any shape. */
	canvas: Canvas;
	/** Sample words in Arabic rather than English. */
	arabic: boolean;
}

/** Sample words in one language, and the text style they are set in. */
export interface Words {
	preset: string;
	text: string;
}
export interface Bilingual {
	en: Words;
	ar: Words;
}
export const wordsFor = ({ en, ar }: Bilingual, arabic: boolean): Words => (arabic ? ar : en);

export type TemplateGroup = "social" | "occasions" | "business" | "travel" | "energy" | "see-through";

export const TEMPLATE_GROUPS: Array<{ key: TemplateGroup; title: string }> = [
	{ key: "social", title: "Everyday and social" },
	{ key: "occasions", title: "Occasions and family" },
	{ key: "travel", title: "Travel and cinema" },
	{ key: "business", title: "Business and food" },
	{ key: "energy", title: "Sport and music" },
	{ key: "see-through", title: "See-through and glass" },
];

export interface ProjectTemplate {
	id: string;
	name: string;
	hint: string;
	group: TemplateGroup;
	/** Photos/videos it uses: at least `min`, at most `max`. */
	min: number;
	max: number;
	build: (mediaCount: number, options: TemplateOptions) => TemplatePlan;
	/** Words for search beyond the name and hint. */
	keywords?: string[];
	/** Pictures that stand in on its card while the project has none. */
	scenes: SceneName[];
}

const fx = (type: string, amount: number): Omit<ClipFx, "id"> => ({ type, amount, enabled: true });
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

const BASE_TEMPLATES: ProjectTemplate[] = [
	{
		id: "reels-cuts",
		name: "Reels quick cuts",
		hint: "Fast cuts with punchy zooms",
		group: "social",
		scenes: ["city", "portrait", "stage", "sea"],
		min: 3,
		max: 12,
		build: (count, { canvas, arabic }) => {
			const n = clamp(count, 3, 12);
			const clips: TemplateClip[] = Array.from({ length: n }, (_, i) => ({
				media: i,
				seconds: 1.1,
				transition: i > 0 ? { type: i % 2 ? "zoom-punch" : "whip-pan", duration: 0.35 } : undefined,
				motion: { loop: { type: "loop-zoom-slow", speed: 2 } },
			}));
			const title = wordsFor({ en: { preset: "yellow-punch", text: "WATCH THIS" }, ar: { preset: "gen-ar-lalezar-bold", text: "شاهد هذا" } }, arabic);
			const ending = wordsFor({ en: { preset: "bold-outline", text: "FOLLOW FOR MORE" }, ar: { preset: "ar-title", text: "تابع للمزيد" } }, arabic);
			return {
				canvas,
				clips,
				texts: [
					{ preset: title.preset, content: title.text, start: 0, seconds: 1.6, y: 0.24, motion: { in: { type: "in-pop", duration: 0.35 } } },
					{ preset: ending.preset, content: ending.text, start: n * 1.1 - 1.4, seconds: 1.4, y: 0.72, motion: { in: { type: "in-pop", duration: 0.3 } } },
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
		group: "social",
		scenes: ["city", "stage", "portrait"],
		min: 3,
		max: 3,
		build: (_count, { canvas, arabic }) => {
			const title = wordsFor({ en: { preset: "neon-green", text: "MY CHANNEL" }, ar: { preset: "ar-neon-green", text: "قناتي" } }, arabic);
			const ending = wordsFor({ en: { preset: "bold-outline", text: "SUBSCRIBE" }, ar: { preset: "ar-title", text: "اشترك الآن" } }, arabic);
			return {
				canvas,
				clips: [0, 1, 2].map((i) => ({
					media: i,
					seconds: 1.4,
					transition: i > 0 ? { type: "glitch", duration: 0.4 } : undefined,
					fx: i === 2 ? [fx("rgb-split", 0.35)] : undefined,
				})),
				texts: [
					{ preset: title.preset, content: title.text, start: 1.4, seconds: 2.8, y: 0.46, motion: { in: { type: "in-zoom-out", duration: 0.4 }, loop: { type: "loop-flicker", speed: 0.6 } } },
					{ preset: ending.preset, content: ending.text, start: 3.2, seconds: 1, y: 0.76, motion: { in: { type: "in-pop", duration: 0.3 } } },
				],
				sounds: [
					{ id: "whoosh", start: 1.2 },
					{ id: "glitch", start: 2.6 },
					{ id: "boom", start: 1.4 },
				],
			};
		},
	},
	{
		id: "before-after",
		name: "Before / After",
		hint: "Two clips one after the other with labels and a flash",
		group: "social",
		scenes: ["dunes", "forest"],
		min: 2,
		max: 2,
		build: (_count, { canvas, arabic }) => {
			const preset = arabic ? "ar-box" : "caption-box";
			return {
				canvas,
				clips: [
					{ media: 0, seconds: 3 },
					{ media: 1, seconds: 3, transition: { type: "flash-zoom", duration: 0.5 } },
				],
				texts: [
					{ preset, content: arabic ? "قبل" : "BEFORE", start: 0, seconds: 3, y: 0.16 },
					{ preset, content: arabic ? "بعد" : "AFTER", start: 3, seconds: 3, y: 0.16 },
				],
				sounds: [{ id: "whoosh", start: 2.65 }],
			};
		},
	},
	{
		id: "slideshow",
		name: "Photo slideshow",
		hint: "Soft zooms and dissolves, title and ending",
		group: "occasions",
		scenes: ["garden", "hills", "portrait", "sea"],
		min: 2,
		max: 20,
		build: (count, { canvas, arabic }) => {
			const n = clamp(count, 2, 20);
			const each = 3;
			const clips: TemplateClip[] = Array.from({ length: n }, (_, i) => ({
				media: i,
				seconds: each,
				transition: i > 0 ? { type: i % 3 === 0 ? "zoom-in" : "dissolve", duration: 0.8 } : undefined,
				motion: { loop: { type: i % 2 ? "loop-pan" : "loop-zoom-slow", speed: 1 } },
			}));
			const total = n * each;
			const title = wordsFor({ en: { preset: "elegant", text: "Our Memories" }, ar: { preset: "ar-gold", text: "ذكرياتنا" } }, arabic);
			const ending = wordsFor({ en: { preset: "elegant", text: "Thank you for watching" }, ar: { preset: "ar-classic", text: "شكراً للمشاهدة" } }, arabic);
			return {
				canvas,
				clips,
				texts: [
					{ preset: title.preset, content: title.text, start: 0.3, seconds: 2.6, y: 0.72, motion: { in: { type: "in-fade", duration: 0.8 }, out: { type: "out-fade", duration: 0.6 } } },
					{ preset: ending.preset, content: ending.text, start: total - 2.5, seconds: 2.4, y: 0.5, motion: { in: { type: "in-fade", duration: 0.8 } } },
				],
				sounds: [],
			};
		},
	},
];

/** By group, in the order the panel shows them. */
export const PROJECT_TEMPLATES: ProjectTemplate[] = TEMPLATE_GROUPS.flatMap(({ key }) =>
	[...BASE_TEMPLATES, ...THEME_TEMPLATES, ...SEE_THROUGH_TEMPLATES].filter((template) => template.group === key),
);

export function getTemplate(id: string): ProjectTemplate | null {
	return PROJECT_TEMPLATES.find((t) => t.id === id) ?? null;
}

/** Total length of a plan in seconds (clips run back to back). */
export function planDuration(plan: TemplatePlan): number {
	return plan.clips.reduce((sum, clip) => sum + clip.seconds, 0);
}
