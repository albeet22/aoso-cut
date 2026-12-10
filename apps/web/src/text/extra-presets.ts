// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The third text style set, built on the larger font library: every preset is
 * a distinct font + colour + finish. Ids start with "x-".
 */
import { BUNDLED_FONT_FAMILIES, BUNDLED_FONTS } from "@/fonts/bundled-fonts";
import type { TextPreset } from "./presets";

const NO_BOX = { "background.enabled": false };
const NO_SHADOW = { "shadow.enabled": false };
const shadow = (color: string, blur: number, x = 0, y = 0) => ({
	"shadow.enabled": true,
	"shadow.color": color,
	"shadow.blur": blur,
	"shadow.offsetX": x,
	"shadow.offsetY": y,
});
const box = (color: string, radius = 30, padX = 30, padY = 14) => ({
	"background.enabled": true,
	"background.color": color,
	"background.cornerRadius": radius,
	"background.paddingX": padX,
	"background.paddingY": padY,
	"background.offsetX": 0,
	"background.offsetY": 0,
});
const slugOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Only fonts that really ship with the app. */
const have = (fonts: string[]) => fonts.filter((f) => BUNDLED_FONT_FAMILIES.has(f));

const PAIRS: Array<[string, string, string]> = [
	["Sunshine", "#ffd23f", "#1a1a1a"], ["Ruby", "#ff3b5c", "#ffffff"], ["Ocean", "#1e88e5", "#ffffff"],
	["Mint", "#2ee6a6", "#0b3d2e"], ["Grape", "#8b5cf6", "#ffffff"], ["Tangerine", "#ff8a00", "#2b1400"],
	["Snow", "#ffffff", "#111111"], ["Night", "#111111", "#ffffff"], ["Rose", "#ff7eb6", "#3b0020"],
	["Lime", "#c6ff3d", "#1d2b00"], ["Sky", "#7dd3fc", "#082f49"], ["Gold", "#f5c542", "#3d2a00"],
];
const GRADIENTS: Array<[string, string, string]> = [
	["Sunset", "#ffd166", "#ef476f"], ["Ocean", "#4cc9f0", "#3a0ca3"], ["Candy", "#ff9de2", "#8c52ff"],
	["Lime", "#d9ed92", "#1a9e5c"], ["Fire", "#ffe066", "#ff3d00"], ["Ice", "#e0fbfc", "#3d5a80"],
	["Peach", "#ffcdb2", "#e5989b"], ["Royal", "#ffd60a", "#5a189a"], ["Mint", "#b9fbc0", "#0096c7"],
	["Rose", "#ffc8dd", "#d00000"], ["Steel", "#f8f9fa", "#495057"], ["Neon", "#00f5d4", "#f15bb5"],
];

const SCRIPT_FONTS = have(["Kaushan Script", "Yellowtail", "Cookie", "Courgette", "Lobster Two", "Playball", "Berkshire Swash", "Damion", "Mr Dafoe", "Homemade Apple", "Parisienne", "Sacramento", "Allura", "Alex Brush", "Pinyon Script"]);
const HAND_FONTS = have(["Amatic SC", "Patrick Hand", "Nothing You Could Do", "Reenie Beanie", "Covered By Your Grace", "Architects Daughter", "Coming Soon", "Gochi Hand", "Schoolbell", "Indie Flower", "Kalam", "Caveat", "Shadows Into Light", "Permanent Marker", "Rock Salt"]);
const DISPLAY_FONTS = have(["Lilita One", "Chewy", "Bubblegum Sans", "Boogaloo", "Carter One", "Concert One", "Passion One", "Paytone One", "Ultra", "Chango", "Rammetto One", "Holtwood One SC", "Graduate", "Dela Gothic One", "Rampart One", "Train One", "Reggae One", "Bagel Fat One", "DynaPuff", "Grandstander", "Fuzzy Bubbles", "Climate Crisis", "Rubik Mono One", "Tilt Warp"]);
const TECH_FONTS = have(["Zen Dots", "Michroma", "Syncopate", "Major Mono Display", "Share Tech Mono", "Wallpoet", "Iceland", "Turret Road", "Oxanium", "Chakra Petch", "Tilt Neon", "Sixtyfour", "Pixelify Sans", "Tiny5", "Workbench"]);
const SANS_FONTS = have(["Work Sans", "DM Sans", "Manrope", "Space Grotesk", "League Spartan", "Lexend", "Outfit", "Sora", "Urbanist", "Plus Jakarta Sans", "Figtree", "Red Hat Display", "Big Shoulders Display", "Fjalla One", "Pathway Gothic One", "League Gothic", "Antonio", "Abel"]);
const SERIF_FONTS = have(["Bitter", "Crimson Text", "EB Garamond", "Cormorant Garamond", "Libre Baskerville", "Prata", "Bodoni Moda", "Old Standard TT", "Philosopher", "Marcellus", "Cinzel Decorative", "Italiana", "Tenor Sans", "Poiret One", "Gloock", "Roboto Slab"]);
const WILD_FONTS = have(["Nosifer", "Butcherman", "Eater", "Frijole", "Rubik Glitch", "Rubik Wet Paint", "Rubik Spray Paint", "Rubik Vinyl", "Rubik Moonrocks", "Rubik Puddles", "Rubik Maze", "Rubik Beastly", "Rubik Bubbles", "Kablammo", "Fascinate", "Faster One", "Bungee Outline", "Bungee Inline", "Bungee Hairline"]);
const STENCIL_FONTS = have(["Saira Stencil One", "Stardos Stencil", "Allerta Stencil", "Six Caps"]);
const ARABIC_ALL = BUNDLED_FONTS.filter((f) => f.arabic).map((f) => f.family);
const NEW_ARABIC = have(["Handjet", "Playpen Sans Arabic", "Beiruti", "Badeen Display", "Ruwudu", "Oi", "Reem Kufi Fun", "Amiri Quran", "Cairo Play", "Alkalami", "Blaka Hollow", "Noto Sans Arabic", "Rubik"]).filter((f) => ARABIC_ALL.includes(f));
const AR_SAMPLES = ["مرحباً بكم", "عنوان رائع", "اشترك الآن", "قصة جديدة", "شكراً لكم", "أهلاً وسهلاً", "عرض خاص", "تابعونا"];

const out: TextPreset[] = [];

SCRIPT_FONTS.forEach((font, i) => {
	out.push({
		id: `x-script-${slugOf(font)}`,
		name: `${font} script`,
		group: "elegant",
		sample: i % 2 ? "Sweet Memories" : "Happy Day",
		params: { fontFamily: font, fontSize: 16, color: "#ffffff", "stroke.width": 0, ...NO_BOX, ...shadow("#000000a0", 12, 0, 4) },
		motion: { in: { type: "in-fade", duration: 0.7 } },
	});
	out.push({
		id: `x-script-gold-${slugOf(font)}`,
		name: `Gold · ${font}`,
		group: "elegant",
		sample: "Celebration",
		params: { fontFamily: font, fontSize: 16, color: "#fff1b8", "gradient.enabled": true, "gradient.color": "#c8901e", "gradient.angle": 180, "stroke.width": 0, ...NO_BOX, ...shadow("#00000099", 10, 0, 4) },
	});
});
HAND_FONTS.forEach((font, i) => {
	out.push({
		id: `x-note-${slugOf(font)}`,
		name: `Note · ${font}`,
		group: "fun",
		sample: "Don't forget!",
		params: { fontFamily: font, fontSize: 11, color: "#1f1f1f", "stroke.width": 0, ...NO_SHADOW, ...box("#fff8d6", 6, 26, 14) },
	});
	const [pairName, fill, edge] = PAIRS[i % PAIRS.length];
	out.push({
		id: `x-hand-${slugOf(font)}`,
		name: `${font} ${pairName}`,
		group: "fun",
		sample: "So good!",
		params: { fontFamily: font, fontSize: 15, color: fill, "stroke.width": 5, "stroke.color": edge, ...NO_BOX, ...shadow("#00000066", 0, 2, 4) },
	});
});
DISPLAY_FONTS.forEach((font, i) => {
	for (const k of [0, 1]) {
		const [pairName, fill, edge] = PAIRS[(i * 2 + k * 5) % PAIRS.length];
		out.push({
			id: `x-bold-${slugOf(font)}-${k}`,
			name: `${font} ${pairName}`,
			group: "outline",
			sample: k ? "LET'S GO" : "BIG NEWS",
			params: { fontFamily: font, fontSize: 17, color: fill, "stroke.width": 7, "stroke.color": edge, ...NO_BOX, ...shadow("#000000aa", 0, 4, 6) },
			...(k ? { motion: { in: { type: "in-pop", duration: 0.4 } } } : {}),
		});
	}
});
TECH_FONTS.forEach((font, i) => {
	for (const k of [0, 1]) {
		const [pairName, glowColour] = PAIRS[(i * 3 + k * 4) % PAIRS.length];
		out.push({
			id: `x-neon-${slugOf(font)}-${k}`,
			name: `Neon ${pairName.toLowerCase()} · ${font}`,
			group: "neon",
			sample: k ? "GAME ON" : "SYSTEM READY",
			params: { fontFamily: font, fontSize: 14, color: "#ffffff", "glow.enabled": true, "glow.color": glowColour, "glow.size": 28, "stroke.width": 0, ...NO_BOX, ...NO_SHADOW },
		});
	}
});
SANS_FONTS.forEach((font, i) => {
	const [pairName, bg, fg] = PAIRS[(i + 4) % PAIRS.length];
	out.push({
		id: `x-label-${slugOf(font)}`,
		name: `${pairName} label · ${font}`,
		group: "labels",
		sample: "Learn more",
		params: { fontFamily: font, fontSize: 10, color: fg, "stroke.width": 0, ...NO_SHADOW, ...box(bg, [100, 20, 0][i % 3], 28, 12) },
	});
	const [capName, capBg] = PAIRS[(i + 9) % PAIRS.length];
	out.push({
		id: `x-caption-${slugOf(font)}`,
		name: `Caption ${capName.toLowerCase()} · ${font}`,
		group: "captions",
		sample: "This is a caption",
		params: { fontFamily: font, fontSize: 8, color: "#ffffff", "stroke.width": 0, ...NO_SHADOW, ...box(`${capBg}d9`, 16, 22, 10) },
	});
});
SERIF_FONTS.forEach((font, i) => {
	out.push({
		id: `x-serif-${slugOf(font)}`,
		name: font,
		group: "elegant",
		sample: i % 2 ? "The Collection" : "Chapter Two",
		params: { fontFamily: font, fontSize: 15, color: "#ffffff", "stroke.width": 0, ...NO_BOX, ...shadow("#00000080", 14, 0, 4) },
		motion: { in: { type: "in-fade", duration: 0.8 } },
	});
	out.push({
		id: `x-serif-gold-${slugOf(font)}`,
		name: `Gold · ${font}`,
		group: "elegant",
		sample: "Gala Night",
		params: { fontFamily: font, fontSize: 15, color: "#fff1b8", "gradient.enabled": true, "gradient.color": "#b8860b", "gradient.angle": 170, "stroke.width": 0, ...NO_BOX, ...shadow("#00000099", 10, 0, 4) },
	});
});
WILD_FONTS.forEach((font, i) => {
	const [pairName, fill, edge] = PAIRS[(i + 1) % PAIRS.length];
	out.push({
		id: `x-wild-${slugOf(font)}`,
		name: `${font} ${pairName}`,
		group: "fun",
		sample: i % 2 ? "WHAT?!" : "SCARY",
		params: { fontFamily: font, fontSize: 17, color: fill, "stroke.width": 3, "stroke.color": edge, ...NO_BOX, ...shadow("#000000aa", 6, 0, 4) },
	});
});
STENCIL_FONTS.forEach((font, i) => {
	const [pairName, fill] = PAIRS[(i * 3 + 2) % PAIRS.length];
	out.push({
		id: `x-stencil-${slugOf(font)}`,
		name: `${font} ${pairName}`,
		group: "titles",
		sample: "MISSION",
		params: { fontFamily: font, fontSize: 18, color: fill, "stroke.width": 0, ...NO_BOX, ...shadow("#000000cc", 0, 3, 3) },
	});
});
NEW_ARABIC.forEach((font, i) => {
	const [pairName, fill, edge] = PAIRS[(i + 3) % PAIRS.length];
	out.push({
		id: `x-ar-${slugOf(font)}-clean`,
		name: font,
		group: "arabic",
		sample: AR_SAMPLES[i % AR_SAMPLES.length],
		params: { fontFamily: font, fontSize: 16, color: "#ffffff", "stroke.width": 0, ...NO_BOX, ...shadow("#000000aa", 12, 0, 4) },
	});
	out.push({
		id: `x-ar-${slugOf(font)}-bold`,
		name: `${font} ${pairName}`,
		group: "arabic",
		sample: AR_SAMPLES[(i + 3) % AR_SAMPLES.length],
		params: { fontFamily: font, fontSize: 17, color: fill, "stroke.width": 6, "stroke.color": edge, ...NO_BOX, ...shadow("#00000088", 0, 3, 5) },
	});
});
ARABIC_ALL.forEach((font, i) => {
	const [pairName, bg, fg] = PAIRS[(i + 6) % PAIRS.length];
	out.push({
		id: `x-ar-label-${slugOf(font)}`,
		name: `${pairName} label · ${font}`,
		group: "arabic",
		sample: AR_SAMPLES[(i + 1) % AR_SAMPLES.length],
		params: { fontFamily: font, fontSize: 11, color: fg, "stroke.width": 0, ...NO_SHADOW, ...box(bg, [100, 20, 0][i % 3], 28, 12) },
	});
	const [glowName, glowColour] = PAIRS[(i * 5 + 2) % PAIRS.length];
	out.push({
		id: `x-ar-neon-${slugOf(font)}`,
		name: `Neon ${glowName.toLowerCase()} · ${font}`,
		group: "arabic",
		sample: AR_SAMPLES[(i + 2) % AR_SAMPLES.length],
		params: { fontFamily: font, fontSize: 15, color: "#ffffff", "glow.enabled": true, "glow.color": glowColour, "glow.size": 28, "stroke.width": 0, ...NO_BOX, ...NO_SHADOW },
	});
	const [gName, g1, g2] = GRADIENTS[i % GRADIENTS.length];
	out.push({
		id: `x-ar-gradient-${slugOf(font)}`,
		name: `${gName} gradient · ${font}`,
		group: "arabic",
		sample: AR_SAMPLES[(i + 5) % AR_SAMPLES.length],
		params: { fontFamily: font, fontSize: 17, color: g1, "gradient.enabled": true, "gradient.color": g2, "gradient.angle": 180, "stroke.width": 0, ...NO_BOX, ...shadow("#00000099", 8, 0, 4) },
	});
});
GRADIENTS.forEach(([name, a, b], i) => {
	for (const font of [DISPLAY_FONTS[i % DISPLAY_FONTS.length], SANS_FONTS[(i * 2) % SANS_FONTS.length]]) {
		if (!font) continue;
		out.push({
			id: `x-gradient-${slugOf(name)}-${slugOf(font)}`,
			name: `${name} gradient · ${font}`,
			group: "styled",
			sample: "COLOURFUL",
			params: { fontFamily: font, fontSize: 17, color: a, "gradient.enabled": true, "gradient.color": b, "gradient.angle": 180, "stroke.width": 0, ...NO_BOX, ...shadow("#00000088", 8, 0, 4) },
		});
	}
});

export const EXTRA_TEXT_PRESETS: TextPreset[] = out;
