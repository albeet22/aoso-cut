// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Text style presets: combinations of font, colour, outline, shadow and
 * background box. Sizes for outline and shadow are a percentage of the
 * font size (see readTextOutlineAndShadow).
 */
import { EXTRA_TEXT_PRESETS } from "./extra-presets";
import { LYRICS_TEXT_PRESETS } from "./lyrics-presets";
import type { ClipMotion } from "@/motion/definitions";
import type { LetterAnim } from "@/text/letters";

export type TextPresetGroup = "lyrics" | "titles" | "styled" | "captions" | "arabic" | "fun" | "animated" | "neon" | "labels" | "outline" | "elegant";

export interface TextPreset {
	id: string;
	name: string;
	group: TextPresetGroup;
	sample: string;
	params: Record<string, string | number | boolean>;
	/** Optional animation applied when the preset adds a new text. */
	motion?: ClipMotion;
	/** Optional letter-by-letter animation for a new text. */
	letterAnim?: LetterAnim;
}

export const TEXT_PRESET_GROUPS: Array<{ key: TextPresetGroup; title: string }> = [
	{ key: "lyrics", title: "Lyrics" },
	{ key: "titles", title: "Titles" },
	{ key: "styled", title: "Gradient & 3D" },
	{ key: "captions", title: "Captions" },
	{ key: "arabic", title: "عربي" },
	{ key: "fun", title: "Fun" },
	{ key: "animated", title: "Animated letters" },
	{ key: "neon", title: "Neon" },
	{ key: "outline", title: "Bold & outline" },
	{ key: "labels", title: "Labels" },
	{ key: "elegant", title: "Elegant" },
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


// ------------------------------------------------------------------ larger library
// Built from fonts shipped with the app (they work offline) and a set of
// colour pairs, so each preset is a distinct font + colour + finish.

const PAIRS: Array<[string, string, string]> = [
	["Sunshine", "#ffd23f", "#1a1a1a"], ["Ruby", "#ff3b5c", "#ffffff"], ["Ocean", "#1e88e5", "#ffffff"],
	["Mint", "#2ee6a6", "#0b3d2e"], ["Grape", "#8b5cf6", "#ffffff"], ["Tangerine", "#ff8a00", "#2b1400"],
	["Snow", "#ffffff", "#111111"], ["Night", "#111111", "#ffffff"], ["Rose", "#ff7eb6", "#3b0020"],
	["Lime", "#c6ff3d", "#1d2b00"], ["Sky", "#7dd3fc", "#082f49"], ["Gold", "#f5c542", "#3d2a00"],
];

const OUTLINE_FONTS = ["Bangers", "Anton", "Bebas Neue", "Luckiest Guy", "Bungee", "Archivo Black", "Russo One", "Titan One", "Sigmar One", "Alfa Slab One", "Black Ops One", "Bowlby One"];
const NEON_FONTS = ["Monoton", "Audiowide", "Orbitron", "Righteous", "Pacifico", "Teko", "Rajdhani", "Exo 2"];
const ELEGANT_FONTS = ["Playfair Display", "Cinzel", "DM Serif Display", "Great Vibes", "Satisfy", "Dancing Script", "Lora", "Abril Fatface", "Yeseva One", "Merriweather"];
const LABEL_FONTS = ["Montserrat", "Poppins", "Inter", "Oswald", "Kanit", "Barlow Condensed", "Josefin Sans", "Raleway", "Quicksand", "Comfortaa", "Staatliches", "Fredoka"];
const ARABIC_FONTS = ["Cairo", "Tajawal", "Almarai", "Changa", "El Messiri", "Lalezar", "Reem Kufi", "Rakkas", "Aref Ruqaa", "Amiri", "Lateef", "Harmattan", "Mada", "Marhey", "Kufam", "Noto Kufi Arabic", "Noto Naskh Arabic", "IBM Plex Sans Arabic", "Readex Pro", "Baloo Bhaijaan 2", "Jomhuria", "Mirza", "Scheherazade New", "Alexandria", "Zain", "Vazirmatn", "Blaka", "Qahiri", "Katibeh", "Lemonada", "Markazi Text", "Gulzar"];
const AR_SAMPLES = ["مرحباً بكم", "عنوان رائع", "اشترك الآن", "قصة جديدة", "شكراً لكم", "أهلاً وسهلاً"];
const LETTER_STYLES_FOR_PRESETS: Array<[LetterAnim["style"], string]> = [
	["pop", "Pop"], ["drop", "Drop"], ["rise", "Rise"], ["spin", "Spin"], ["slide", "Slide"], ["wave", "Wave"], ["bounce", "Bounce"], ["swing", "Swing"], ["jitter", "Jitter"],
];

function slugOf(text: string): string {
	return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const MORE_TEXT_PRESETS: TextPreset[] = [
	// Bold lettering with a thick edge and a hard shadow.
	...OUTLINE_FONTS.map((font, i): TextPreset => {
		const [pairName, fill, edge] = PAIRS[i % PAIRS.length];
		return {
			id: `gen-outline-${slugOf(font)}`,
			name: `${font} ${pairName}`,
			group: "outline",
			sample: "BIG NEWS",
			params: { fontFamily: font, fontSize: 18, color: fill, "stroke.width": 7, "stroke.color": edge, ...NO_BOX, ...shadow("#000000aa", 0, 4, 6) },
		};
	}),
	...OUTLINE_FONTS.map((font, i): TextPreset => {
		const [pairName, fill] = PAIRS[(i + 5) % PAIRS.length];
		return {
			id: `gen-sticker-${slugOf(font)}`,
			name: `${font} sticker`,
			group: "outline",
			sample: "WOW!",
			params: { fontFamily: font, fontSize: 18, color: "#ffffff", "stroke.width": 10, "stroke.color": fill, ...NO_BOX, ...shadow("#00000066", 10, 0, 6) },
			motion: { in: { type: "in-pop", duration: 0.4 } },
		};
	}),
	// Neon: glow in the colour of the letters.
	...NEON_FONTS.flatMap((font, i): TextPreset[] =>
		[0, 1].map((k) => {
			const [pairName, glowColour] = PAIRS[(i * 2 + k) % PAIRS.length];
			return {
				id: `gen-neon-${slugOf(font)}-${k}`,
				name: `Neon ${pairName.toLowerCase()} · ${font}`,
				group: "neon",
				sample: "OPEN LATE",
				params: { fontFamily: font, fontSize: 16, color: "#ffffff", "glow.enabled": true, "glow.color": glowColour, "glow.size": 30, "stroke.width": 0, ...NO_BOX, ...NO_SHADOW },
			};
		}),
	),
	// Labels: text on a coloured box.
	...LABEL_FONTS.map((font, i): TextPreset => {
		const [pairName, bg, fg] = PAIRS[(i + 2) % PAIRS.length];
		return {
			id: `gen-label-${slugOf(font)}`,
			name: `${pairName} label · ${font}`,
			group: "labels",
			sample: "Read more",
			params: { fontFamily: font, fontSize: 10, color: fg, "stroke.width": 0, ...NO_SHADOW, ...box(bg, i % 3 === 0 ? 100 : i % 3 === 1 ? 20 : 0, 28, 12) },
		};
	}),
	...LABEL_FONTS.map((font, i): TextPreset => {
		const [pairName, bg] = PAIRS[(i + 7) % PAIRS.length];
		return {
			id: `gen-caption-${slugOf(font)}`,
			name: `Caption ${pairName.toLowerCase()} · ${font}`,
			group: "captions",
			sample: "This is a caption",
			params: { fontFamily: font, fontSize: 8, color: "#ffffff", "stroke.width": 0, ...NO_SHADOW, ...box(`${bg}d9`, 16, 22, 10) },
		};
	}),
	// Elegant serif and script.
	...ELEGANT_FONTS.map((font, i): TextPreset => {
		const [, colour] = PAIRS[[6, 11, 8, 10, 0][i % 5]];
		return {
			id: `gen-elegant-${slugOf(font)}`,
			name: font,
			group: "elegant",
			sample: i % 2 ? "Our Wedding" : "Chapter One",
			params: { fontFamily: font, fontSize: 15, color: colour, "stroke.width": 0, ...NO_BOX, ...shadow("#00000080", 14, 0, 4) },
			motion: { in: { type: "in-fade", duration: 0.8 } },
		};
	}),
	...ELEGANT_FONTS.slice(0, 6).map((font, i): TextPreset => ({
		id: `gen-gold-${slugOf(font)}`,
		name: `Gold · ${font}`,
		group: "elegant",
		sample: "Gala Night",
		params: { fontFamily: font, fontSize: 15, color: "#fff1b8", "gradient.enabled": true, "gradient.color": "#c8901e", "gradient.angle": 180 - i * 10, "stroke.width": 0, ...NO_BOX, ...shadow("#00000099", 10, 0, 4) },
	})),
	// Arabic: every Arabic font in two finishes.
	...ARABIC_FONTS.flatMap((font, i): TextPreset[] => {
		const [pairName, fill, edge] = PAIRS[i % PAIRS.length];
		return [
			{
				id: `gen-ar-${slugOf(font)}-clean`,
				name: `${font}`,
				group: "arabic",
				sample: AR_SAMPLES[i % AR_SAMPLES.length],
				params: { fontFamily: font, fontSize: 16, color: "#ffffff", "stroke.width": 0, ...NO_BOX, ...shadow("#000000aa", 12, 0, 4) },
			},
			{
				id: `gen-ar-${slugOf(font)}-bold`,
				name: `${font} ${pairName}`,
				group: "arabic",
				sample: AR_SAMPLES[(i + 3) % AR_SAMPLES.length],
				params: { fontFamily: font, fontSize: 17, color: fill, "stroke.width": 6, "stroke.color": edge, ...NO_BOX, ...shadow("#00000088", 0, 3, 5) },
			},
		];
	}),
	// Animated letters (English and Arabic).
	...LETTER_STYLES_FOR_PRESETS.flatMap(([style, label], i): TextPreset[] => {
		const [, fill, edge] = PAIRS[(i + 1) % PAIRS.length];
		return [
			{
				id: `gen-anim-${style}`,
				name: `${label} letters`,
				group: "animated",
				sample: "HELLO THERE",
				params: { fontFamily: OUTLINE_FONTS[i % OUTLINE_FONTS.length], fontSize: 17, color: fill, "stroke.width": 6, "stroke.color": edge, ...NO_BOX, ...shadow("#00000088", 0, 3, 5) },
				letterAnim: { style, speed: 1, out: false },
			},
			{
				id: `gen-anim-${style}-ar`,
				name: `${label} · عربي`,
				group: "animated",
				sample: "أهلاً بكم في القناة",
				params: { fontFamily: ARABIC_FONTS[(i * 3) % ARABIC_FONTS.length], fontSize: 16, color: "#ffffff", "stroke.width": 5, "stroke.color": PAIRS[(i + 4) % PAIRS.length][1], ...NO_BOX, ...shadow("#00000088", 0, 3, 5) },
				letterAnim: { style, speed: 1, out: false },
			},
		];
	}),
];

export const TEXT_PRESETS: TextPreset[] = [
	// ------------------------------------------------- see-through and glass
	{
		id: "glass-title",
		name: "Glass title",
		group: "titles",
		sample: "Frosted",
		params: {
			fontFamily: "Poppins", fontWeight: "bold", fontSize: 11, color: "#ffffff", letterSpacing: 1,
			"stroke.width": 0, ...NO_BOX, ...shadow("#00000066", 24, 0, 3),
		},
		motion: { in: { type: "in-fade", duration: 0.6 } },
	},
	{
		id: "glass-label",
		name: "Glass label",
		group: "labels",
		sample: "See-through box",
		params: {
			fontFamily: "Poppins", fontWeight: "bold", fontSize: 8, color: "#ffffff",
			"stroke.width": 0, ...NO_SHADOW, ...box("#ffffff38", 36, 34, 16),
		},
	},
	{
		id: "ar-glass",
		name: "Glass (Arabic)",
		group: "arabic",
		sample: "زجاجي",
		params: {
			fontFamily: "Cairo", fontWeight: "bold", fontSize: 11, color: "#ffffff",
			"stroke.width": 0, ...NO_BOX, ...shadow("#00000066", 24, 0, 3),
		},
		motion: { in: { type: "in-fade", duration: 0.6 } },
	},
	{
		id: "hollow-white",
		name: "Hollow outline",
		group: "outline",
		sample: "HOLLOW",
		params: {
			fontFamily: "Anton", fontSize: 16, color: "#ffffff00", letterSpacing: 2,
			"stroke.width": 4, "stroke.color": "#ffffff", ...NO_BOX, ...NO_SHADOW,
		},
	},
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
	// ---------------------------------------------------------------- gradient & 3D
	{
		id: "sunset-gradient",
		name: "Sunset",
		group: "styled",
		sample: "GOLDEN HOUR",
		params: {
			fontFamily: "Anton", fontSize: 17, color: "#ffd23f",
			"gradient.enabled": true, "gradient.color": "#ff3c78", "gradient.angle": 180,
			"stroke.width": 0, ...NO_BOX, ...shadow("#00000088", 18, 0, 6),
		},
		motion: { in: { type: "in-pop", duration: 0.5 } },
	},
	{
		id: "ocean-gradient",
		name: "Ocean",
		group: "styled",
		sample: "DEEP BLUE",
		params: {
			fontFamily: "Bebas Neue", fontSize: 19, color: "#4ef0ff", letterSpacing: 3,
			"gradient.enabled": true, "gradient.color": "#3a3bff", "gradient.angle": 90,
			"stroke.width": 0, ...NO_BOX, ...NO_SHADOW,
		},
	},
	{
		id: "retro-80s",
		name: "Retro 80s",
		group: "styled",
		sample: "RETRO WAVE",
		params: {
			fontFamily: "Righteous", fontSize: 16, color: "#ffe3f7",
			"gradient.enabled": true, "gradient.color": "#ff2bd6", "gradient.angle": 180,
			"extrude.depth": 7, "extrude.color": "#3b0a6b",
			"stroke.width": 0, ...NO_BOX, ...NO_SHADOW,
		},
		motion: { in: { type: "in-zoom-out", duration: 0.45 } },
	},
	{
		id: "block-3d",
		name: "3D block",
		group: "styled",
		sample: "BOOM!",
		params: {
			fontFamily: "Luckiest Guy", fontSize: 20, color: "#ffe14d",
			"extrude.depth": 12, "extrude.color": "#c2410c",
			"stroke.width": 4, "stroke.color": "#3b1600",
			...NO_BOX, ...NO_SHADOW,
		},
		motion: { in: { type: "in-pop", duration: 0.45 } },
	},
	{
		id: "chrome",
		name: "Chrome",
		group: "styled",
		sample: "METAL",
		params: {
			fontFamily: "Archivo Black", fontSize: 17, color: "#ffffff",
			"gradient.enabled": true, "gradient.color": "#6b7280", "gradient.angle": 180,
			"stroke.width": 3, "stroke.color": "#1f2937",
			"extrude.depth": 4, "extrude.color": "#111827",
			...NO_BOX, ...NO_SHADOW,
		},
	},
	{
		id: "neon-green",
		name: "Neon glow",
		group: "styled",
		sample: "OPEN LATE",
		params: {
			fontFamily: "Monoton", fontSize: 13, color: "#eaffe9",
			"glow.enabled": true, "glow.color": "#22ff6a", "glow.size": 30,
			"stroke.width": 0, ...NO_BOX, ...NO_SHADOW,
		},
		motion: { loop: { type: "loop-flicker", speed: 0.5 } },
	},
	{
		id: "fire",
		name: "Fire",
		group: "styled",
		sample: "HOT DEAL",
		params: {
			fontFamily: "Bangers", fontSize: 19, color: "#fff176", letterSpacing: 2,
			"gradient.enabled": true, "gradient.color": "#ff3d00", "gradient.angle": 180,
			"glow.enabled": true, "glow.color": "#ff6d00", "glow.size": 22,
			"stroke.width": 0, ...NO_BOX, ...NO_SHADOW,
		},
		motion: { loop: { type: "loop-pulse", speed: 0.6 } },
	},
	{
		id: "ice",
		name: "Ice",
		group: "styled",
		sample: "FROZEN",
		params: {
			fontFamily: "Bungee", fontSize: 15, color: "#ffffff",
			"gradient.enabled": true, "gradient.color": "#7dd3fc", "gradient.angle": 160,
			"glow.enabled": true, "glow.color": "#bae6fd", "glow.size": 14,
			"stroke.width": 2, "stroke.color": "#0369a1",
			...NO_BOX, ...NO_SHADOW,
		},
	},
	{
		id: "ar-gold-3d",
		name: "ذهبي مجسم",
		group: "arabic",
		sample: "مبارك",
		params: {
			fontFamily: "Lalezar", fontSize: 22, color: "#fff3b0",
			"gradient.enabled": true, "gradient.color": "#d4a017", "gradient.angle": 180,
			"extrude.depth": 6, "extrude.color": "#6b4500",
			"stroke.width": 0, ...NO_BOX, ...NO_SHADOW,
		},
		motion: { in: { type: "in-pop", duration: 0.5 } },
	},
	{
		id: "ar-neon-green",
		name: "نيون أخضر",
		group: "arabic",
		sample: "مفتوح",
		params: {
			fontFamily: "Reem Kufi", fontWeight: "bold", fontSize: 18, color: "#eaffe9",
			"glow.enabled": true, "glow.color": "#22ff6a", "glow.size": 28,
			"stroke.width": 0, ...NO_BOX, ...NO_SHADOW,
		},
	},
	{
		id: "ar-sunset",
		name: "غروب",
		group: "arabic",
		sample: "مساء الخير",
		params: {
			fontFamily: "Changa", fontWeight: "bold", fontSize: 17, color: "#ffd23f",
			"gradient.enabled": true, "gradient.color": "#ff3c78", "gradient.angle": 90,
			"stroke.width": 0, ...NO_BOX, ...shadow("#00000080", 16, 0, 5),
		},
	},
	...MORE_TEXT_PRESETS,
	...EXTRA_TEXT_PRESETS,
	...LYRICS_TEXT_PRESETS,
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
		"gradient.enabled": false,
		"glow.enabled": false,
		"extrude.depth": 0,
	};
	return { ...base, ...preset.params };
}
