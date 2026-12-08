// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Text style presets: combinations of font, colour, outline, shadow and
 * background box. Sizes for outline and shadow are a percentage of the
 * font size (see readTextOutlineAndShadow).
 */
import type { ClipMotion } from "@/motion/definitions";

export type TextPresetGroup = "titles" | "captions" | "arabic" | "fun";

export interface TextPreset {
	id: string;
	name: string;
	group: TextPresetGroup;
	sample: string;
	params: Record<string, string | number | boolean>;
	/** Optional animation applied when the preset adds a new text. */
	motion?: ClipMotion;
}

export const TEXT_PRESET_GROUPS: Array<{ key: TextPresetGroup; title: string }> = [
	{ key: "titles", title: "Titles" },
	{ key: "captions", title: "Captions" },
	{ key: "arabic", title: "عربي" },
	{ key: "fun", title: "Fun" },
];

const NO_BOX = { "background.enabled": false };
const NO_SHADOW = { "shadow.enabled": false };

function shadow(color: string, blur: number, x = 0, y = 0) {
	return {
		"shadow.enabled": true,
		"shadow.color": color,
		"shadow.blur": blur,
		"shadow.offsetX": x,
		"shadow.offsetY": y,
	};
}

function box(color: string, radius = 30, padX = 30, padY = 14) {
	return {
		"background.enabled": true,
		"background.color": color,
		"background.cornerRadius": radius,
		"background.paddingX": padX,
		"background.paddingY": padY,
		"background.offsetX": 0,
		"background.offsetY": 0,
	};
}

export const TEXT_PRESETS: TextPreset[] = [
	// ---------------------------------------------------------------- titles
	{
		id: "bold-outline",
		name: "Bold outline",
		group: "titles",
		sample: "BIG TITLE",
		params: {
			fontFamily: "Anton", fontSize: 16, color: "#ffffff", fontWeight: "normal",
			"stroke.width": 9, "stroke.color": "#111111", letterSpacing: 1,
			...NO_BOX, ...shadow("#000000", 0, 4, 6),
		},
		motion: { in: { type: "in-pop", duration: 0.5 } },
	},
	{
		id: "yellow-punch",
		name: "Yellow punch",
		group: "titles",
		sample: "WATCH THIS",
		params: {
			fontFamily: "Bebas Neue", fontSize: 18, color: "#ffd23f",
			"stroke.width": 8, "stroke.color": "#000000", letterSpacing: 2,
			...NO_BOX, ...shadow("#e5262f", 0, 6, 6),
		},
		motion: { in: { type: "in-zoom-out", duration: 0.4 } },
	},
	{
		id: "neon-pink",
		name: "Neon",
		group: "titles",
		sample: "NEON NIGHTS",
		params: {
			fontFamily: "Monoton", fontSize: 13, color: "#ffe6f7",
			"stroke.width": 0, ...NO_BOX, ...shadow("#ff2bd6", 45, 0, 0),
		},
		motion: { loop: { type: "loop-flicker", speed: 0.6 } },
	},
	{
		id: "neon-blue",
		name: "Neon blue",
		group: "titles",
		sample: "Electric",
		params: {
			fontFamily: "Righteous", fontSize: 15, color: "#e6fbff",
			"stroke.width": 0, ...NO_BOX, ...shadow("#19c3ff", 40, 0, 0),
		},
	},
	{
		id: "cinematic",
		name: "Cinematic",
		group: "titles",
		sample: "THE JOURNEY",
		params: {
			fontFamily: "Montserrat", fontWeight: "bold", fontSize: 12, color: "#f5efe6",
			letterSpacing: 12, "stroke.width": 0, ...NO_BOX, ...shadow("#000000", 25, 0, 4),
		},
		motion: { in: { type: "in-blur", duration: 1.2 }, out: { type: "out-fade", duration: 0.8 } },
	},
	{
		id: "retro-pop",
		name: "Retro",
		group: "titles",
		sample: "RETRO",
		params: {
			fontFamily: "Bungee", fontSize: 16, color: "#ff7a1a",
			"stroke.width": 5, "stroke.color": "#fff3d6",
			...NO_BOX, ...shadow("#2f6bff", 0, 9, 9),
		},
	},
	{
		id: "elegant",
		name: "Elegant",
		group: "titles",
		sample: "Wedding Day",
		params: {
			fontFamily: "Dancing Script", fontWeight: "bold", fontSize: 18, color: "#ffffff",
			"stroke.width": 0, ...NO_BOX, ...shadow("#000000", 18, 0, 3),
		},
		motion: { in: { type: "in-fade", duration: 1 } },
	},
	{
		id: "gaming",
		name: "Gaming",
		group: "titles",
		sample: "GAME OVER",
		params: {
			fontFamily: "Press Start 2P", fontSize: 10, color: "#7dff5a",
			"stroke.width": 7, "stroke.color": "#0b2a06", ...NO_BOX, ...shadow("#000000", 0, 5, 5),
		},
	},
	{
		id: "comic-burst",
		name: "Comic",
		group: "titles",
		sample: "KAPOW!",
		params: {
			fontFamily: "Bangers", fontSize: 19, color: "#ffe14d", letterSpacing: 2,
			"stroke.width": 9, "stroke.color": "#1b1b1f", ...NO_BOX, ...shadow("#e5262f", 0, 7, 7),
		},
		motion: { in: { type: "in-elastic", duration: 0.7 } },
	},
	// -------------------------------------------------------------- captions
	{
		id: "caption-classic",
		name: "Classic",
		group: "captions",
		sample: "This is a caption",
		params: {
			fontFamily: "Poppins", fontWeight: "bold", fontSize: 9, color: "#ffffff",
			"stroke.width": 7, "stroke.color": "#000000", ...NO_BOX, ...NO_SHADOW,
		},
	},
	{
		id: "caption-box",
		name: "Black box",
		group: "captions",
		sample: "Caption in a box",
		params: {
			fontFamily: "Rubik", fontWeight: "bold", fontSize: 9, color: "#ffffff",
			"stroke.width": 0, ...NO_SHADOW, ...box("#000000cc", 20, 26, 12),
		},
	},
	{
		id: "caption-highlight",
		name: "Highlight",
		group: "captions",
		sample: "Highlighted words",
		params: {
			fontFamily: "Montserrat", fontWeight: "bold", fontSize: 9, color: "#111111",
			"stroke.width": 0, ...NO_SHADOW, ...box("#ffd23f", 14, 24, 10),
		},
	},
	{
		id: "caption-soft",
		name: "Soft shadow",
		group: "captions",
		sample: "Clean and soft",
		params: {
			fontFamily: "Poppins", fontWeight: "bold", fontSize: 9, color: "#ffffff",
			"stroke.width": 0, ...NO_BOX, ...shadow("#000000", 30, 0, 4),
		},
	},
	{
		id: "caption-white-box",
		name: "White box",
		group: "captions",
		sample: "Story style",
		params: {
			fontFamily: "Fredoka", fontWeight: "bold", fontSize: 10, color: "#111111",
			"stroke.width": 0, ...NO_SHADOW, ...box("#ffffff", 40, 28, 12),
		},
	},
	{
		id: "caption-yellow",
		name: "Yellow",
		group: "captions",
		sample: "Bright subtitles",
		params: {
			fontFamily: "Archivo Black", fontSize: 9, color: "#ffd23f",
			"stroke.width": 7, "stroke.color": "#000000", ...NO_BOX, ...NO_SHADOW,
		},
	},
	// ---------------------------------------------------------------- arabic
	{
		id: "ar-title",
		name: "عنوان عريض",
		group: "arabic",
		sample: "عنوان قوي",
		params: {
			fontFamily: "Lalezar", fontSize: 18, color: "#ffffff",
			"stroke.width": 8, "stroke.color": "#111111", ...NO_BOX, ...shadow("#000000", 0, 4, 6),
		},
		motion: { in: { type: "in-pop", duration: 0.5 } },
	},
	{
		id: "ar-gold",
		name: "ذهبي",
		group: "arabic",
		sample: "مبارك",
		params: {
			fontFamily: "Rakkas", fontSize: 19, color: "#ffd36b",
			"stroke.width": 4, "stroke.color": "#5a3a00", ...NO_BOX, ...shadow("#000000", 22, 0, 5),
		},
	},
	{
		id: "ar-caption",
		name: "ترجمة",
		group: "arabic",
		sample: "هذا نص الترجمة",
		params: {
			fontFamily: "Cairo", fontWeight: "bold", fontSize: 9, color: "#ffffff",
			"stroke.width": 7, "stroke.color": "#000000", ...NO_BOX, ...NO_SHADOW,
		},
	},
	{
		id: "ar-box",
		name: "صندوق",
		group: "arabic",
		sample: "نص داخل صندوق",
		params: {
			fontFamily: "Tajawal", fontWeight: "bold", fontSize: 10, color: "#ffffff",
			"stroke.width": 0, ...NO_SHADOW, ...box("#e5262fee", 24, 28, 10),
		},
	},
	{
		id: "ar-neon",
		name: "نيون",
		group: "arabic",
		sample: "سهرة",
		params: {
			fontFamily: "Reem Kufi", fontWeight: "bold", fontSize: 18, color: "#e9fbff",
			"stroke.width": 0, ...NO_BOX, ...shadow("#19c3ff", 40, 0, 0),
		},
	},
	{
		id: "ar-classic",
		name: "كلاسيكي",
		group: "arabic",
		sample: "بسم الله",
		params: {
			fontFamily: "Amiri", fontWeight: "bold", fontSize: 18, color: "#fff8e8",
			"stroke.width": 0, ...NO_BOX, ...shadow("#000000", 20, 0, 4),
		},
		motion: { in: { type: "in-fade", duration: 1 } },
	},
	{
		id: "ar-fun",
		name: "مرح",
		group: "arabic",
		sample: "يلا نبدأ",
		params: {
			fontFamily: "Changa", fontWeight: "bold", fontSize: 16, color: "#ff3d7f",
			"stroke.width": 6, "stroke.color": "#ffffff", ...NO_BOX, ...shadow("#7a3cff", 0, 6, 6),
		},
		motion: { loop: { type: "loop-bounce", speed: 1 } },
	},
	// ------------------------------------------------------------------- fun
	{
		id: "bubble",
		name: "Bubble",
		group: "fun",
		sample: "So cute!",
		params: {
			fontFamily: "Luckiest Guy", fontSize: 17, color: "#ff8fc8",
			"stroke.width": 8, "stroke.color": "#ffffff", ...NO_BOX, ...shadow("#7a3cff", 0, 6, 6),
		},
		motion: { loop: { type: "loop-jelly", speed: 1 } },
	},
	{
		id: "marker",
		name: "Marker",
		group: "fun",
		sample: "Note to self",
		params: {
			fontFamily: "Permanent Marker", fontSize: 14, color: "#111111",
			"stroke.width": 0, ...NO_SHADOW, ...box("#ffe14d", 6, 26, 12),
		},
	},
	{
		id: "handwritten",
		name: "Handwritten",
		group: "fun",
		sample: "dear diary",
		params: {
			fontFamily: "Caveat", fontWeight: "bold", fontSize: 18, color: "#ffffff",
			"stroke.width": 0, ...NO_BOX, ...shadow("#000000", 10, 2, 3),
		},
	},
	{
		id: "spooky",
		name: "Stencil",
		group: "fun",
		sample: "MISSION",
		params: {
			fontFamily: "Black Ops One", fontSize: 15, color: "#d8ff3d",
			"stroke.width": 5, "stroke.color": "#1b2400", ...NO_BOX, ...shadow("#000000", 18, 0, 4),
		},
	},
	{
		id: "script-pop",
		name: "Script",
		group: "fun",
		sample: "Summer",
		params: {
			fontFamily: "Pacifico", fontSize: 18, color: "#ffffff",
			"stroke.width": 6, "stroke.color": "#ff5a1f", ...NO_BOX, ...shadow("#ff5a1f", 0, 5, 5),
		},
		motion: { loop: { type: "loop-float", speed: 1 } },
	},
];

/** Params that make up a style; content and position are left alone. */
export const STYLE_PARAM_KEYS = [
	"fontFamily", "fontSize", "fontWeight", "fontStyle", "color", "letterSpacing",
	"stroke.width", "stroke.color",
	"shadow.enabled", "shadow.color", "shadow.blur", "shadow.offsetX", "shadow.offsetY",
	"background.enabled", "background.color", "background.cornerRadius",
	"background.paddingX", "background.paddingY", "background.offsetX", "background.offsetY",
] as const;

/** Every style key gets a value, so switching presets never leaves leftovers. */
export function presetStyleParams(preset: TextPreset): Record<string, string | number | boolean> {
	const base: Record<string, string | number | boolean> = {
		fontWeight: "normal",
		fontStyle: "normal",
		letterSpacing: 0,
		"stroke.width": 0,
		"stroke.color": "#000000",
		"shadow.enabled": false,
		"background.enabled": false,
	};
	return { ...base, ...preset.params };
}
