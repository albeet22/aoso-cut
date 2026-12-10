// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** The third title set: new original layouts, each in twelve colours, plus the classic layouts in six more colours. */
import type { TitleDefinition } from "./definitions";
import { classicTitles, io } from "./more-definitions";

const NEW_ACCENTS: Array<[string, string, string]> = [
	["teal", "Teal", "#0d9488"], ["gold", "Gold", "#d4a017"], ["navy", "Navy", "#1e3a8a"],
	["black", "Black", "#111111"], ["mint", "Mint", "#10b981"], ["coral", "Coral", "#ff6f61"],
];
const ALL_ACCENTS: Array<[string, string, string]> = [
	["red", "Red", "#e5262f"], ["blue", "Blue", "#2563eb"], ["green", "Green", "#16a34a"],
	["purple", "Purple", "#7c3aed"], ["orange", "Orange", "#f97316"], ["pink", "Pink", "#ec4899"],
	...NEW_ACCENTS,
];

type Layout = (id: string, name: string, accent: string) => TitleDefinition;

const LAYOUTS: Layout[] = [
	(id, name, accent) => ({
		id: `x-box-name-${id}`,
		name: `Name box · ${name}`,
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "box", x: -0.27, y: 0.33, w: 0.36, h: 0.15, fill: accent, radius: 6, motion: io("in-slide-right", "out-slide-left", 0.45) },
			{ kind: "text", x: -0.27, y: 0.305, content: "Your Name", size: 5.2, color: "#ffffff", font: "Oswald", bold: true, start: 0.25, seconds: 4.5, motion: io("in-fade") },
			{ kind: "text", x: -0.27, y: 0.365, content: "Job title", size: 3.2, color: "#ffffffd9", font: "Montserrat", start: 0.4, seconds: 4.3, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-side-bar-${id}`,
		name: `Side bar · ${name}`,
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "box", x: -0.43, y: 0.33, w: 0.01, h: 0.13, fill: accent, motion: io("in-wipe-right", "out-fade", 0.35) },
			{ kind: "text", x: -0.3, y: 0.305, content: "Your Name", size: 5, color: "#ffffff", font: "Poppins", bold: true, shadow: true, start: 0.2, seconds: 4.6, motion: io("in-slide-right") },
			{ kind: "text", x: -0.3, y: 0.36, content: "Something about you", size: 3, color: "#ffffff", font: "Poppins", shadow: true, start: 0.35, seconds: 4.4, motion: io("in-slide-right") },
		],
	}),
	(id, name, accent) => ({
		id: `x-ar-box-${id}`,
		name: `اسم عربي · ${name}`,
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "box", x: 0.27, y: 0.33, w: 0.36, h: 0.15, fill: accent, radius: 10, motion: io("in-slide-left", "out-slide-right", 0.45) },
			{ kind: "text", x: 0.27, y: 0.305, content: "الاسم الكامل", size: 5.4, color: "#ffffff", font: "Tajawal", bold: true, start: 0.25, seconds: 4.5, motion: io("in-fade") },
			{ kind: "text", x: 0.27, y: 0.37, content: "المسمى أو المكان", size: 3.4, color: "#ffffffe0", font: "Tajawal", start: 0.4, seconds: 4.3, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-handle-${id}`,
		name: `Handle · ${name}`,
		group: "lower",
		seconds: 4,
		layers: [
			{ kind: "box", x: -0.3, y: 0.38, w: 0.3, h: 0.085, fill: "#ffffff", radius: 60, motion: io("in-pop", "out-fade", 0.4) },
			{ kind: "box", x: -0.415, y: 0.38, w: 0.055, h: 0.085, fill: accent, radius: 60, start: 0.15, seconds: 3.85, motion: io("in-pop") },
			{ kind: "text", x: -0.415, y: 0.38, content: "@", size: 4.4, color: "#ffffff", font: "Montserrat", bold: true, start: 0.25, seconds: 3.75, motion: io("in-fade") },
			{ kind: "text", x: -0.27, y: 0.38, content: "yourname", size: 3.8, color: "#111111", font: "Montserrat", bold: true, start: 0.3, seconds: 3.7, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-breaking-${id}`,
		name: `Breaking bar · ${name}`,
		group: "lower",
		seconds: 6,
		layers: [
			{ kind: "box", x: 0.06, y: 0.4, w: 0.9, h: 0.08, fill: "#ffffff", motion: io("in-wipe-right", "out-fade", 0.4) },
			{ kind: "box", x: -0.33, y: 0.4, w: 0.18, h: 0.08, fill: accent, start: 0.2, seconds: 5.8, motion: io("in-wipe-right", "out-fade", 0.3) },
			{ kind: "text", x: -0.33, y: 0.4, content: "BREAKING", size: 3.6, color: "#ffffff", font: "Oswald", bold: true, start: 0.35, seconds: 5.6, motion: io("in-fade") },
			{ kind: "text", x: 0.12, y: 0.4, content: "Headline goes here", size: 3.6, color: "#111111", font: "Oswald", start: 0.5, seconds: 5.4, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-ar-news-${id}`,
		name: `شريط عاجل · ${name}`,
		group: "lower",
		seconds: 6,
		layers: [
			{ kind: "box", x: -0.06, y: 0.4, w: 0.9, h: 0.085, fill: "#ffffff", motion: io("in-slide-left", "out-fade", 0.4) },
			{ kind: "box", x: 0.34, y: 0.4, w: 0.16, h: 0.085, fill: accent, start: 0.2, seconds: 5.8, motion: io("in-fade") },
			{ kind: "text", x: 0.34, y: 0.4, content: "عاجل", size: 4.4, color: "#ffffff", font: "Cairo", bold: true, start: 0.3, seconds: 5.7, motion: io("in-pop") },
			{ kind: "text", x: -0.1, y: 0.4, content: "نص الخبر هنا", size: 4, color: "#111111", font: "Cairo", bold: true, start: 0.5, seconds: 5.4, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-place-${id}`,
		name: `Place · ${name}`,
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "box", x: -0.36, y: 0.34, w: 0.035, h: 0.06, fill: accent, radius: 60, motion: io("in-drop-bounce", "out-fade", 0.6) },
			{ kind: "text", x: -0.22, y: 0.335, content: "City, Country", size: 4.6, color: "#ffffff", font: "Montserrat", bold: true, shadow: true, start: 0.3, seconds: 4.5, motion: io("in-slide-right") },
			{ kind: "text", x: -0.22, y: 0.385, content: "Day 1", size: 3, color: accent, font: "Montserrat", bold: true, shadow: true, start: 0.45, seconds: 4.3, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-minimal-${id}`,
		name: `Minimal intro · ${name}`,
		group: "intro",
		seconds: 4,
		layers: [
			{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#f8f6f1", motion: io("in-fade", "out-fade", 0.3) },
			{ kind: "box", x: 0, y: 0.07, w: 0.18, h: 0.006, fill: accent, start: 0.5, seconds: 3.3, motion: io("in-wipe-right") },
			{ kind: "text", x: 0, y: -0.03, content: "The Story", size: 11, color: "#1a1a1a", font: "Playfair Display", bold: true, start: 0.15, seconds: 3.7, motion: io("in-blur", "out-fade", 0.6) },
			{ kind: "text", x: 0, y: 0.13, content: "chapter one", size: 3.6, color: accent, font: "Montserrat", spacing: 6, start: 0.7, seconds: 3.1, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-split-intro-${id}`,
		name: `Split intro · ${name}`,
		group: "intro",
		seconds: 4,
		layers: [
			{ kind: "box", x: 0, y: -0.25, w: 1, h: 0.5, fill: accent, motion: io("in-slide-down", "out-slide-up", 0.45) },
			{ kind: "box", x: 0, y: 0.25, w: 1, h: 0.5, fill: "#111111", motion: io("in-slide-up", "out-slide-down", 0.45) },
			{ kind: "text", x: 0, y: -0.1, content: "BIG", size: 15, color: "#ffffff", font: "Bebas Neue", start: 0.35, seconds: 3.5, motion: io("in-slide-down", "out-fade") },
			{ kind: "text", x: 0, y: 0.12, content: "NEWS", size: 15, color: accent, font: "Bebas Neue", start: 0.45, seconds: 3.4, motion: io("in-slide-up", "out-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-ar-elegant-${id}`,
		name: `مقدمة أنيقة · ${name}`,
		group: "intro",
		seconds: 4,
		layers: [
			{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#0d0b14", motion: io("in-fade", "out-fade", 0.3) },
			{ kind: "text", x: 0, y: -0.05, content: "حكاية جميلة", size: 12, color: "#ffffff", font: "El Messiri", bold: true, start: 0.2, seconds: 3.6, motion: io("in-zoom-out", "out-fade", 0.6) },
			{ kind: "box", x: 0, y: 0.08, w: 0.2, h: 0.008, fill: accent, start: 0.6, seconds: 3.2, motion: io("in-wipe-right") },
			{ kind: "text", x: 0, y: 0.16, content: "بقلم صاحب القناة", size: 4, color: accent, font: "El Messiri", start: 0.8, seconds: 3, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-ar-follow-${id}`,
		name: `تابعنا · ${name}`,
		group: "outro",
		seconds: 5,
		layers: [
			{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#101018", motion: io("in-fade", "out-fade", 0.4) },
			{ kind: "text", x: 0, y: -0.1, content: "شكراً للمشاهدة", size: 9, color: "#ffffff", font: "Lalezar", start: 0.2, seconds: 4.6, motion: io("in-pop") },
			{ kind: "box", x: 0, y: 0.1, w: 0.32, h: 0.11, fill: accent, radius: 60, start: 0.6, seconds: 4.2, motion: io("in-elastic") },
			{ kind: "text", x: 0, y: 0.1, content: "تابعنا", size: 5.4, color: "#ffffff", font: "Cairo", bold: true, start: 0.75, seconds: 4, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-subscribe-${id}`,
		name: `Subscribe button · ${name}`,
		group: "outro",
		seconds: 4,
		layers: [
			{ kind: "box", x: 0, y: 0.3, w: 0.36, h: 0.12, fill: accent, radius: 14, motion: io("in-pop", "out-pop", 0.4) },
			{ kind: "text", x: 0, y: 0.3, content: "SUBSCRIBE", size: 5.4, color: "#ffffff", font: "Montserrat", bold: true, start: 0.2, seconds: 3.8, motion: io("in-fade") },
			{ kind: "text", x: 0, y: 0.4, content: "and turn on notifications", size: 2.8, color: "#ffffff", font: "Montserrat", shadow: true, start: 0.45, seconds: 3.5, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-end-card-${id}`,
		name: `End card · ${name}`,
		group: "outro",
		seconds: 8,
		layers: [
			{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#0b0b0f", motion: io("in-fade", "out-fade", 0.4) },
			{ kind: "text", x: 0, y: -0.33, content: "Watch next", size: 6, color: "#ffffff", font: "Poppins", bold: true, start: 0.2, seconds: 7.6, motion: io("in-slide-down") },
			{ kind: "box", x: -0.22, y: 0.02, w: 0.38, h: 0.38, fill: "#1f1f27", radius: 12, start: 0.35, seconds: 7.4, motion: io("in-pop") },
			{ kind: "box", x: 0.22, y: 0.02, w: 0.38, h: 0.38, fill: "#1f1f27", radius: 12, start: 0.5, seconds: 7.3, motion: io("in-pop") },
			{ kind: "box", x: 0, y: 0.33, w: 0.26, h: 0.08, fill: accent, radius: 60, start: 0.8, seconds: 7, motion: io("in-elastic") },
			{ kind: "text", x: 0, y: 0.33, content: "SUBSCRIBE", size: 3.6, color: "#ffffff", font: "Montserrat", bold: true, start: 0.95, seconds: 6.9, motion: io("in-fade") },
		],
	}),
	(id, name, accent) => ({
		id: `x-quote-${id}`,
		name: `Quote · ${name}`,
		group: "intro",
		seconds: 5,
		layers: [
			{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#111111", motion: io("in-fade", "out-fade", 0.4) },
			{ kind: "text", x: -0.3, y: -0.2, content: "“", size: 20, color: accent, font: "Playfair Display", bold: true, start: 0.2, seconds: 4.6, motion: io("in-pop") },
			{ kind: "text", x: 0, y: -0.02, content: "A line worth remembering", size: 6.4, color: "#ffffff", font: "Playfair Display", start: 0.4, seconds: 4.4, motion: io("in-blur") },
			{ kind: "text", x: 0, y: 0.13, content: "— Someone wise", size: 3.6, color: accent, font: "Montserrat", start: 0.9, seconds: 3.9, motion: io("in-fade") },
		],
	}),
];

const out: TitleDefinition[] = [...classicTitles(NEW_ACCENTS)];
for (const layout of LAYOUTS) {
	for (const [id, name, accent] of ALL_ACCENTS) out.push(layout(id, name, accent));
}

export const EXTRA_TITLES: TitleDefinition[] = out;
