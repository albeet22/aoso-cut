// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * See-through templates: video seen only through big letters, and frosted
 * glass panels (the video blurred behind a see-through card). They keep the
 * project's own shape (wide, tall or square).
 */
import type { ProjectTemplate, TemplateClip, TemplateGlass, TemplateText } from "./definitions";

const WIDE = { width: 1920, height: 1080 };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const tall = (canvas: { width: number; height: number }) => canvas.height > canvas.width;

/** Letters filled with the first video, then a zoom into the full picture. */
function seeThrough({
	id,
	name,
	hint,
	word,
	font,
	background,
	outline,
	keywords,
}: {
	id: string;
	name: string;
	hint: string;
	word: string;
	font: string;
	background: string;
	outline?: string;
	keywords: string[];
}): ProjectTemplate {
	return {
		id,
		name,
		hint,
		min: 1,
		max: 10,
		anyShape: true,
		keywords,
		build: (count, canvas = WIDE) => {
			const n = clamp(count, 1, 10);
			// Fewer letters fit across a tall screen, so they get smaller.
			const size = tall(canvas) ? 0.2 : 0.42;
			const clips: TemplateClip[] = [
				{
					media: 0,
					seconds: 3.2,
					motion: { loop: { type: "loop-zoom-slow", speed: 1 } },
					textMask: { content: word, fontFamily: font, fontWeight: "bold", size, outline },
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
	preset,
	place,
	keywords,
}: {
	id: string;
	name: string;
	hint: string;
	title: string;
	preset: string;
	/** Where the card sits. */
	place: "bottom" | "middle";
	keywords: string[];
}): ProjectTemplate {
	return {
		id,
		name,
		hint,
		min: 1,
		max: 12,
		anyShape: true,
		keywords,
		build: (count, canvas = WIDE) => {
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
				{ preset, content: title, start: 0.2, seconds: total - 0.2, y, motion: { in: { type: "in-fade", duration: 0.7 } } },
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
		word: "DREAM",
		font: "Anton",
		background: "#0b0b0f",
		outline: "#ffffff55",
		keywords: ["transparent", "see-through", "text mask", "knockout", "letters", "شفاف", "شفافة", "كتابة شفافة", "قناع"],
	}),
	seeThrough({
		id: "see-through-text-white",
		name: "Letters on white",
		hint: "Video inside bold letters on a clean white screen",
		word: "SUMMER",
		font: "Anton",
		background: "#ffffff",
		keywords: ["transparent", "see-through", "text mask", "white", "letters", "شفاف", "شفافة", "أبيض"],
	}),
	seeThrough({
		id: "see-through-text-ar",
		name: "فيديو داخل الحروف",
		hint: "Your video inside big Arabic letters",
		word: "حلم",
		font: "Lalezar",
		background: "#0b0b0f",
		outline: "#ffffff55",
		keywords: ["transparent", "see-through", "text mask", "arabic", "شفاف", "شفافة", "كتابة شفافة", "حروف"],
	}),
	frostedGlass({
		id: "frosted-glass",
		name: "Frosted glass",
		hint: "A see-through glass card over your video, with your title",
		title: "Your title here",
		preset: "glass-title",
		place: "bottom",
		keywords: ["glass", "frosted", "blur", "transparent", "glassmorphism", "زجاج", "زجاجي", "شفاف", "ضبابي"],
	}),
	frostedGlass({
		id: "frosted-glass-center",
		name: "Glass card",
		hint: "A frosted card in the middle with a big title",
		title: "NEW",
		preset: "glass-title",
		place: "middle",
		keywords: ["glass", "frosted", "card", "transparent", "زجاج", "بطاقة", "شفاف"],
	}),
	frostedGlass({
		id: "frosted-glass-ar",
		name: "زجاج شفاف",
		hint: "Frosted glass card with an Arabic title",
		title: "عنوانك هنا",
		preset: "ar-glass",
		place: "bottom",
		keywords: ["glass", "frosted", "arabic", "زجاج", "زجاجي", "شفاف", "ضبابي"],
	}),
];
