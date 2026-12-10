// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** More titles: a few original layouts, each in several colour sets and fonts. */
import type { ClipMotion } from "@/motion/definitions";
import type { TitleDefinition } from "./definitions";

export const io = (inType: string, outType = "out-fade", inSeconds = 0.5, outSeconds = 0.4): ClipMotion => ({
	in: { type: inType, duration: inSeconds },
	out: { type: outType, duration: outSeconds },
});

const ACCENTS: Array<[string, string, string]> = [
	["red", "Red", "#e5262f"], ["blue", "Blue", "#2563eb"], ["green", "Green", "#16a34a"],
	["purple", "Purple", "#7c3aed"], ["orange", "Orange", "#f97316"], ["pink", "Pink", "#ec4899"],
];

const out: TitleDefinition[] = [];

/** The eight classic layouts in the given colours. */
export function classicTitles(accents: Array<[string, string, string]>): TitleDefinition[] {
	const out: TitleDefinition[] = [];
	for (const [id, name, accent] of accents) {
		out.push({
			id: `lt-tag-${id}`,
			name: `Tag · ${name}`,
			group: "lower",
			seconds: 5,
			layers: [
				{ kind: "box", x: -0.3, y: 0.31, w: 0.3, h: 0.09, fill: accent, radius: 4, motion: io("in-wipe-right", "out-wipe-right", 0.4) },
				{ kind: "box", x: -0.32, y: 0.39, w: 0.26, h: 0.065, fill: "#111111", radius: 4, start: 0.15, seconds: 4.85, motion: io("in-wipe-right", "out-wipe-right", 0.4) },
				{ kind: "text", x: -0.3, y: 0.31, content: "Your Name", size: 4.6, color: "#ffffff", font: "Montserrat", bold: true, start: 0.3, seconds: 4.4, motion: io("in-fade") },
				{ kind: "text", x: -0.32, y: 0.39, content: "Title or place", size: 3, color: "#ffffff", font: "Montserrat", start: 0.45, seconds: 4.2, motion: io("in-fade") },
			],
		});
		out.push({
			id: `lt-line-${id}`,
			name: `Underline · ${name}`,
			group: "lower",
			seconds: 5,
			layers: [
				{ kind: "text", x: -0.28, y: 0.3, content: "Your Name", size: 5.4, color: "#ffffff", font: "Poppins", bold: true, shadow: true, motion: io("in-slide-up") },
				{ kind: "box", x: -0.28, y: 0.355, w: 0.22, h: 0.008, fill: accent, start: 0.2, seconds: 4.8, motion: io("in-wipe-right", "out-wipe-right", 0.45) },
				{ kind: "text", x: -0.28, y: 0.39, content: "@yourchannel", size: 3.2, color: accent, font: "Poppins", start: 0.35, seconds: 4.4, shadow: true, motion: io("in-fade") },
			],
		});
		out.push({
			id: `lt-ar-${id}`,
			name: `عربي · ${name}`,
			group: "lower",
			seconds: 5,
			layers: [
				{ kind: "box", x: 0.28, y: 0.33, w: 0.34, h: 0.12, fill: "#ffffff", radius: 12, motion: io("in-slide-left", "out-fade", 0.45) },
				{ kind: "box", x: 0.46, y: 0.33, w: 0.012, h: 0.12, fill: accent, motion: io("in-fade") },
				{ kind: "text", x: 0.28, y: 0.31, content: "الاسم هنا", size: 5.4, color: "#111111", font: "Cairo", bold: true, start: 0.25, seconds: 4.6, motion: io("in-slide-up") },
				{ kind: "text", x: 0.28, y: 0.365, content: "المسمى الوظيفي", size: 3.4, color: accent, font: "Cairo", start: 0.4, seconds: 4.4, motion: io("in-fade") },
			],
		});
		out.push({
			id: `lt-pill-${id}`,
			name: `Pill · ${name}`,
			group: "lower",
			seconds: 4,
			layers: [
				{ kind: "box", x: 0, y: 0.36, w: 0.4, h: 0.1, fill: accent, radius: 60, motion: io("in-pop", "out-fade", 0.4) },
				{ kind: "text", x: 0, y: 0.36, content: "Follow for more", size: 4.4, color: "#ffffff", font: "Fredoka", bold: true, start: 0.2, seconds: 3.6, motion: io("in-fade") },
			],
		});
		out.push({
			id: `intro-bold-${id}`,
			name: `Bold intro · ${name}`,
			group: "intro",
			seconds: 4,
			layers: [
				{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: accent, motion: io("in-fade", "out-fade", 0.3) },
				{ kind: "text", x: 0, y: -0.05, content: "BIG TITLE", size: 16, color: "#ffffff", font: "Anton", spacing: 2, start: 0.2, seconds: 3.6, motion: io("in-zoom-out", "out-fade", 0.5) },
				{ kind: "text", x: 0, y: 0.12, content: "a short line under it", size: 4.2, color: "#ffffffcc", font: "Montserrat", start: 0.6, seconds: 3.2, motion: io("in-slide-up") },
			],
		});
		out.push({
			id: `intro-ar-${id}`,
			name: `مقدمة · ${name}`,
			group: "intro",
			seconds: 4,
			layers: [
				{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#0b0b10", motion: io("in-fade", "out-fade", 0.3) },
				{ kind: "box", x: 0, y: 0.1, w: 0.25, h: 0.01, fill: accent, start: 0.5, seconds: 3.3, motion: io("in-wipe-right") },
				{ kind: "text", x: 0, y: -0.04, content: "عنوان الفيديو", size: 13, color: "#ffffff", font: "Lalezar", start: 0.15, seconds: 3.7, motion: io("in-pop", "out-fade", 0.5) },
				{ kind: "text", x: 0, y: 0.17, content: "الحلقة الأولى", size: 4.4, color: accent, font: "Cairo", bold: true, start: 0.7, seconds: 3.1, motion: io("in-fade") },
			],
		});
		out.push({
			id: `intro-neon-${id}`,
			name: `Neon intro · ${name}`,
			group: "intro",
			seconds: 4,
			layers: [
				{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#05010f", motion: io("in-fade", "out-fade", 0.3) },
				{ kind: "text", x: 0, y: 0, content: "TONIGHT", size: 14, color: "#ffffff", font: "Monoton", glow: accent, start: 0.2, seconds: 3.6, motion: io("in-fade", "out-fade", 0.8) },
			],
		});
		out.push({
			id: `outro-${id}`,
			name: `Thanks · ${name}`,
			group: "outro",
			seconds: 5,
			layers: [
				{ kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "#0f0f14", motion: io("in-fade", "out-fade", 0.4) },
				{ kind: "text", x: 0, y: -0.12, content: "Thanks for watching", size: 8, color: "#ffffff", font: "Poppins", bold: true, start: 0.2, seconds: 4.6, motion: io("in-slide-up") },
				{ kind: "box", x: 0, y: 0.08, w: 0.3, h: 0.1, fill: accent, radius: 60, start: 0.6, seconds: 4.2, motion: io("in-pop") },
				{ kind: "text", x: 0, y: 0.08, content: "SUBSCRIBE", size: 4.6, color: "#ffffff", font: "Montserrat", bold: true, start: 0.75, seconds: 4.05, motion: io("in-fade") },
				{ kind: "text", x: 0, y: 0.22, content: "شكراً للمشاهدة", size: 4.6, color: "#ffffffb3", font: "Cairo", start: 1, seconds: 3.8, motion: io("in-fade") },
			],
		});
	}
	return out;
}

out.push(...classicTitles(ACCENTS));

export const MORE_TITLES: TitleDefinition[] = out;
