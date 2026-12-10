// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Ready-made titles: lower thirds, intros and outros. Each is a small stack of
 * texts and boxes with their own timing and animation; ./apply.ts puts them on
 * the timeline as ordinary clips. Original designs.
 *
 * Places are fractions of the canvas from its centre (x: -0.5 left … 0.5
 * right, y: -0.5 top … 0.5 bottom); box sizes are fractions of the canvas
 * width and height; text size is in the text tool's units (15 ≈ 1/6 of the
 * canvas height).
 */
import type { ClipMotion } from "@/motion/definitions";
import { MORE_TITLES } from "./more-definitions";
import { EXTRA_TITLES } from "./extra-definitions";

export type TitleGroup = "lower" | "intro" | "outro";

interface LayerBase {
	x: number;
	y: number;
	/** Seconds after the title starts. */
	start?: number;
	/** Seconds on screen (default: until the title ends). */
	seconds?: number;
	motion?: ClipMotion;
}

export interface TitleTextLayer extends LayerBase {
	kind: "text";
	content: string;
	size: number;
	color: string;
	font?: string;
	bold?: boolean;
	spacing?: number;
	outline?: { width: number; color: string };
	glow?: string;
	shadow?: boolean;
}

export interface TitleBoxLayer extends LayerBase {
	kind: "box";
	w: number;
	h: number;
	fill: string;
	radius?: number;
}

export type TitleLayer = TitleTextLayer | TitleBoxLayer;

export interface TitleDefinition {
	id: string;
	name: string;
	group: TitleGroup;
	seconds: number;
	layers: TitleLayer[];
}

export const TITLE_GROUPS: Array<{ key: TitleGroup; title: string }> = [
	{ key: "lower", title: "Lower thirds" },
	{ key: "intro", title: "Intros" },
	{ key: "outro", title: "Outros" },
];

const inOut = (inType: string, outType = "out-fade", inSeconds = 0.5, outSeconds = 0.4): ClipMotion => ({
	in: { type: inType, duration: inSeconds },
	out: { type: outType, duration: outSeconds },
});

export const TITLES: TitleDefinition[] = [
	// ------------------------------------------------------------ lower thirds
	{
		id: "lt-clean",
		name: "Clean bar",
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "box", x: -0.27, y: 0.33, w: 0.36, h: 0.13, fill: "#ffffff", radius: 6, motion: inOut("in-wipe-right", "out-fade", 0.45) },
			{ kind: "box", x: -0.4525, y: 0.33, w: 0.009, h: 0.13, fill: "#2563eb", motion: inOut("in-fade", "out-fade", 0.3) },
			{ kind: "text", x: -0.27, y: 0.31, content: "Your Name", size: 5.5, color: "#111111", font: "Inter", bold: true, start: 0.25, seconds: 4.75, motion: inOut("in-slide-up", "out-fade", 0.4) },
			{ kind: "text", x: -0.27, y: 0.36, content: "Job title · Company", size: 3.4, color: "#2563eb", font: "Inter", start: 0.4, seconds: 4.6, motion: inOut("in-fade", "out-fade", 0.4) },
		],
	},
	{
		id: "lt-block",
		name: "Colour block",
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "box", x: -0.3, y: 0.31, w: 0.3, h: 0.09, fill: "#f97316", motion: inOut("in-wipe-right", "out-fade", 0.4) },
			{ kind: "box", x: -0.3, y: 0.39, w: 0.3, h: 0.065, fill: "#111111", start: 0.15, seconds: 4.85, motion: inOut("in-wipe-right", "out-fade", 0.4) },
			{ kind: "text", x: -0.3, y: 0.31, content: "BREAKING NEWS", size: 4.6, color: "#ffffff", font: "Anton", spacing: 2, start: 0.3, seconds: 4.7, motion: inOut("in-fade") },
			{ kind: "text", x: -0.3, y: 0.39, content: "Something just happened", size: 3, color: "#ffffff", font: "Inter", start: 0.45, seconds: 4.55, motion: inOut("in-fade") },
		],
	},
	{
		id: "lt-neon",
		name: "Neon line",
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "text", x: -0.25, y: 0.3, content: "Your Name", size: 6, color: "#ffffff", font: "Montserrat", bold: true, glow: "#22d3ee", motion: inOut("in-blur", "out-fade", 0.5) },
			{ kind: "box", x: -0.25, y: 0.355, w: 0.3, h: 0.006, fill: "#22d3ee", start: 0.2, seconds: 4.8, motion: inOut("in-wipe-right", "out-fade", 0.5) },
			{ kind: "text", x: -0.25, y: 0.395, content: "@yourchannel", size: 3.2, color: "#a5f3fc", font: "Montserrat", start: 0.45, seconds: 4.55, motion: inOut("in-fade") },
		],
	},
	{
		id: "lt-arabic",
		name: "عربي",
		group: "lower",
		seconds: 5,
		layers: [
			{ kind: "box", x: 0.27, y: 0.33, w: 0.36, h: 0.14, fill: "#0f172a", radius: 10, motion: inOut("in-wipe-right", "out-fade", 0.45) },
			{ kind: "box", x: 0.4525, y: 0.33, w: 0.009, h: 0.14, fill: "#eab308", motion: inOut("in-fade", "out-fade", 0.3) },
			{ kind: "text", x: 0.27, y: 0.305, content: "الاسم هنا", size: 5.5, color: "#ffffff", font: "Cairo", bold: true, start: 0.25, seconds: 4.75, motion: inOut("in-slide-up") },
			{ kind: "text", x: 0.27, y: 0.36, content: "المسمى الوظيفي", size: 3.4, color: "#eab308", font: "Cairo", start: 0.4, seconds: 4.6, motion: inOut("in-fade") },
		],
	},
	{
		id: "lt-pill",
		name: "Social handle",
		group: "lower",
		seconds: 4,
		layers: [
			{ kind: "box", x: 0, y: 0.38, w: 0.26, h: 0.085, fill: "#ffffff", radius: 60, motion: inOut("in-pop", "out-zoom-out", 0.45) },
			{ kind: "text", x: 0, y: 0.38, content: "@yourname", size: 4, color: "#e11d48", font: "Poppins", bold: true, start: 0.15, seconds: 3.85, motion: inOut("in-fade") },
		],
	},
	// ---------------------------------------------------------------- intros
	{
		id: "in-reveal",
		name: "Big reveal",
		group: "intro",
		seconds: 4,
		layers: [
			{ kind: "box", x: 0, y: -0.1, w: 0.42, h: 0.004, fill: "#ffffff", motion: inOut("in-wipe-right", "out-fade", 0.6) },
			{ kind: "text", x: 0, y: 0, content: "THE TITLE", size: 13, color: "#ffffff", font: "Bebas Neue", spacing: 8, start: 0.3, seconds: 3.7, motion: inOut("in-zoom-out", "out-fade", 0.8, 0.5) },
			{ kind: "box", x: 0, y: 0.1, w: 0.42, h: 0.004, fill: "#ffffff", motion: inOut("in-wipe-right", "out-fade", 0.6) },
			{ kind: "text", x: 0, y: 0.15, content: "A short subtitle", size: 3.4, color: "#d4d4d8", font: "Inter", spacing: 3, start: 0.9, seconds: 3.1, motion: inOut("in-fade", "out-fade", 0.6) },
		],
	},
	{
		id: "in-cinema",
		name: "Cinematic",
		group: "intro",
		seconds: 5,
		layers: [
			{ kind: "box", x: 0, y: -0.44, w: 1.02, h: 0.13, fill: "#000000", motion: inOut("in-slide-down", "out-fade", 0.8) },
			{ kind: "box", x: 0, y: 0.44, w: 1.02, h: 0.13, fill: "#000000", motion: inOut("in-slide-up", "out-fade", 0.8) },
			{ kind: "text", x: 0, y: 0, content: "CHAPTER ONE", size: 6, color: "#f5f5f4", font: "Cinzel", spacing: 12, start: 0.6, seconds: 4.4, motion: inOut("in-fade", "out-fade", 1.2, 0.8) },
		],
	},
	{
		id: "in-pop",
		name: "Bold pop",
		group: "intro",
		seconds: 3.5,
		layers: [
			{ kind: "box", x: 0, y: 0, w: 0.62, h: 0.3, fill: "#facc15", radius: 24, motion: inOut("in-elastic", "out-zoom-in", 0.6, 0.35) },
			{ kind: "text", x: 0, y: -0.02, content: "LET'S GO!", size: 11, color: "#111111", font: "Anton", start: 0.25, seconds: 3.25, motion: inOut("in-pop", "out-zoom-in", 0.5, 0.35) },
		],
	},
	{
		id: "in-arabic",
		name: "مقدمة عربية",
		group: "intro",
		seconds: 4,
		layers: [
			{ kind: "text", x: 0, y: -0.03, content: "عنوان الفيديو", size: 11, color: "#ffffff", font: "Cairo", bold: true, glow: "#f59e0b", motion: inOut("in-zoom-out", "out-fade", 0.8) },
			{ kind: "box", x: 0, y: 0.09, w: 0.25, h: 0.006, fill: "#f59e0b", start: 0.5, seconds: 3.5, motion: inOut("in-wipe-right", "out-fade", 0.6) },
			{ kind: "text", x: 0, y: 0.15, content: "وصف قصير", size: 4, color: "#fde68a", font: "Cairo", start: 0.8, seconds: 3.2, motion: inOut("in-fade") },
		],
	},
	{
		id: "in-countdown",
		name: "Countdown",
		group: "intro",
		seconds: 4,
		layers: [
			{ kind: "text", x: 0, y: 0, content: "3", size: 26, color: "#ffffff", font: "Anton", outline: { width: 6, color: "#111111" }, seconds: 0.8, motion: { in: { type: "in-pop", duration: 0.3 } } },
			{ kind: "text", x: 0, y: 0, content: "2", size: 26, color: "#ffffff", font: "Anton", outline: { width: 6, color: "#111111" }, start: 0.8, seconds: 0.8, motion: { in: { type: "in-pop", duration: 0.3 } } },
			{ kind: "text", x: 0, y: 0, content: "1", size: 26, color: "#ffffff", font: "Anton", outline: { width: 6, color: "#111111" }, start: 1.6, seconds: 0.8, motion: { in: { type: "in-pop", duration: 0.3 } } },
			{ kind: "text", x: 0, y: 0, content: "GO!", size: 20, color: "#facc15", font: "Anton", outline: { width: 6, color: "#111111" }, start: 2.4, seconds: 1.6, motion: inOut("in-elastic", "out-fade", 0.5, 0.3) },
		],
	},
	// ---------------------------------------------------------------- outros
	{
		id: "out-thanks",
		name: "Thanks for watching",
		group: "outro",
		seconds: 5,
		layers: [
			{ kind: "text", x: 0, y: -0.04, content: "Thanks for watching", size: 8, color: "#ffffff", font: "Pacifico", shadow: true, motion: inOut("in-rise", "out-fade", 0.7, 0.6) },
			{ kind: "text", x: 0, y: 0.1, content: "See you in the next one", size: 3.6, color: "#e4e4e7", font: "Inter", start: 0.7, seconds: 4.3, motion: inOut("in-fade", "out-fade", 0.6) },
		],
	},
	{
		id: "out-subscribe",
		name: "Subscribe",
		group: "outro",
		seconds: 5,
		layers: [
			{ kind: "box", x: 0, y: 0.05, w: 0.3, h: 0.12, fill: "#dc2626", radius: 16, start: 0.2, seconds: 4.8, motion: { in: { type: "in-pop", duration: 0.5 }, loop: { type: "loop-pulse", speed: 0.8 }, out: { type: "out-fade", duration: 0.4 } } },
			{ kind: "text", x: 0, y: 0.05, content: "SUBSCRIBE", size: 5, color: "#ffffff", font: "Inter", bold: true, spacing: 2, start: 0.2, seconds: 4.8, motion: { in: { type: "in-pop", duration: 0.5 }, loop: { type: "loop-pulse", speed: 0.8 }, out: { type: "out-fade", duration: 0.4 } } },
			{ kind: "text", x: 0, y: -0.12, content: "Like · Share · Subscribe", size: 4, color: "#ffffff", font: "Inter", shadow: true, motion: inOut("in-fade", "out-fade", 0.5) },
		],
	},
	{
		id: "out-follow",
		name: "Follow me",
		group: "outro",
		seconds: 4,
		layers: [
			{ kind: "text", x: 0, y: -0.07, content: "Follow for more", size: 6.5, color: "#ffffff", font: "Poppins", bold: true, shadow: true, motion: inOut("in-slide-up", "out-fade", 0.5) },
			{ kind: "box", x: 0, y: 0.06, w: 0.3, h: 0.085, fill: "#ffffff", radius: 60, start: 0.4, seconds: 3.6, motion: inOut("in-pop", "out-fade", 0.45) },
			{ kind: "text", x: 0, y: 0.06, content: "@yourname", size: 4, color: "#7c3aed", font: "Poppins", bold: true, start: 0.55, seconds: 3.45, motion: inOut("in-fade") },
		],
	},
	{
		id: "out-end",
		name: "The End",
		group: "outro",
		seconds: 4,
		layers: [
			{ kind: "text", x: 0, y: 0, content: "The End", size: 12, color: "#ffffff", font: "Playfair Display", motion: inOut("in-fade", "out-fade", 1.2, 1) },
			{ kind: "box", x: 0, y: 0.1, w: 0.14, h: 0.004, fill: "#ffffff", start: 0.8, seconds: 3.2, motion: inOut("in-wipe-right", "out-fade", 0.8, 1) },
		],
	},
	...MORE_TITLES,
	...EXTRA_TITLES,
];
