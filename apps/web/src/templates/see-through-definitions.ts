// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * See-through templates: video seen only through big letters, and frosted
 * glass panels (the video blurred behind a see-through card).
 */
import type { SceneName } from "@/preview-art/scenes";
import type { ProjectTemplate, TemplateClip, TemplateGlass, TemplateText } from "./definitions";

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const tall = (canvas: { width: number; height: number }) => canvas.height > canvas.width;

/** Letters filled with the first video, then a zoom into the full picture. */
function seeThrough({
	id,
	name,
	hint,
	word,
	background,
	outline,
	keywords,
	scenes,
}: {
	id: string;
	name: string;
	hint: string;
	word: { en: string; ar: string };
	background: string;
	outline?: string;
	keywords: string[];
	scenes: SceneName[];
}): ProjectTemplate {
	return {
		id,
		name,
		hint,
		group: "see-through",
		scenes,
		min: 1,
		max: 10,
		keywords,
		build: (count, { canvas, arabic }) => {
			const n = clamp(count, 1, 10);
			// Fewer letters fit across a tall screen, so they get smaller.
			const size = tall(canvas) ? 0.2 : 0.42;
			const clips: TemplateClip[] = [
				{
					media: 0,
					seconds: 3.2,
					motion: { loop: { type: "loop-zoom-slow", speed: 1 } },
					textMask: { content: arabic ? word.ar : word.en, fontFamily: arabic ? "Lalezar" : "Anton", fontWeight: "bold", size, outline },
				},
				...Array.from({ length: n }, (_, i) => ({
					media: i,
					seconds: 2.6,
					transition: { type: i === 0 ? "zoom-in" : "dissolve", duration: i === 0 ? 0.7 : 0.6 },
					motion: { loop: { type: "loop-zoom-slow", speed: 1 } },
				})),
			];
			return { canvas, clips, texts: [], sounds: [{ id: "whoosh", start: 2.75 }], background };
		},
	};
}

/** Photos and videos behind a frosted glass card that holds the words. */
function frostedGlass({
	id,
	name,
	hint,
	title,
	place,
	keywords,
	scenes,
}: {
	id: string;
	name: string;
	hint: string;
	title: { en: string; ar: string };
	/** Where the card sits. */
	place: "bottom" | "middle";
	keywords: string[];
	scenes: SceneName[];
}): ProjectTemplate {
	return {
		id,
		name,
		hint,
		group: "see-through",
		scenes,
		min: 1,
		max: 12,
		keywords,
		build: (count, { canvas, arabic }) => {
			const n = clamp(count, 1, 12);
			const each = 3.2;
			const clips: TemplateClip[] = Array.from({ length: n }, (_, i) => ({
				media: i,
				seconds: each,
				transition: i > 0 ? { type: "blur-dissolve", duration: 0.7 } : undefined,
				motion: { loop: { type: i % 2 ? "loop-pan" : "loop-zoom-slow", speed: 1 } },
			}));
			const total = n * each;
			const isTall = tall(canvas);
			const y = place === "bottom" ? (isTall ? 0.74 : 0.76) : 0.5;
			const width = isTall ? 0.84 : place === "middle" ? 0.56 : 0.7;
			const height = isTall ? (place === "middle" ? 0.16 : 0.12) : place === "middle" ? 0.3 : 0.2;
			const glass: TemplateGlass[] = [
				{ start: 0, seconds: total, x: 0.5, y, width, height, blur: 45, tint: "#ffffff24", border: "#ffffff70", radius: 14 },
			];
			const texts: TemplateText[] = [
				{ preset: arabic ? "ar-glass" : "glass-title", content: arabic ? title.ar : title.en, start: 0.2, seconds: total - 0.2, y, maxWidth: width * 0.88, maxLines: 1, motion: { in: { type: "in-fade", duration: 0.7 } } },
			];
			return { canvas, clips, texts, sounds: [], glass };
		},
	};
}

export const SEE_THROUGH_TEMPLATES: ProjectTemplate[] = [
	seeThrough({
		id: "see-through-text",
		name: "Video through letters",
		hint: "Your video seen only inside big letters, then a zoom into it",
		word: { en: "DREAM", ar: "حلم" },
		background: "#0b0b0f",
		outline: "#ffffff55",
		keywords: ["transparent", "see-through", "text mask", "knockout", "letters", "شفاف", "شفافة", "كتابة شفافة", "قناع", "حروف"],
		scenes: ["sea", "dunes", "garden"],
	}),
	seeThrough({
		id: "see-through-text-white",
		name: "Letters on white",
		hint: "Video inside bold letters on a clean white screen",
		word: { en: "SUMMER", ar: "صيف" },
		background: "#ffffff",
		keywords: ["transparent", "see-through", "text mask", "white", "letters", "شفاف", "شفافة", "أبيض"],
		scenes: ["garden", "sea", "balloons"],
	}),
	frostedGlass({
		id: "frosted-glass",
		name: "Frosted glass",
		hint: "A see-through glass card over your video, with your title",
		title: { en: "Your title here", ar: "عنوانك هنا" },
		place: "bottom",
		keywords: ["glass", "frosted", "blur", "transparent", "glassmorphism", "زجاج", "زجاجي", "شفاف", "ضبابي"],
		scenes: ["city", "forest", "sea"],
	}),
	frostedGlass({
		id: "frosted-glass-center",
		name: "Glass card",
		hint: "A frosted card in the middle with a big title",
		title: { en: "NEW", ar: "جديد" },
		place: "middle",
		keywords: ["glass", "frosted", "card", "transparent", "زجاج", "بطاقة", "شفاف"],
		scenes: ["dunes", "garden", "room"],
	}),
];
