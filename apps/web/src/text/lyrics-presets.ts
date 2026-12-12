// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * "Lyrics" text styles: elegant script and calligraphy fonts with a soft
 * glow, whose words drift in out of a blur and fade away again, like lyric
 * videos. One tap in Captions › Caption style › Styles gives the whole look.
 */
import type { LetterStyle } from "./letters";
import type { TextPreset } from "./presets";

const NO_BOX = { "background.enabled": false };
const NO_SHADOW = { "shadow.enabled": false };

/** Name, text colour, glow colour, glow size, word animation. */
const LOOKS: Array<[string, string, string, number, LetterStyle]> = [
	["Moonlight", "#ffffff", "#ffffff", 18, "dream"],
	["Rose glow", "#fff0f5", "#ff8fc4", 22, "dream"],
	["Golden hour", "#fff6dc", "#ffc35a", 20, "blur"],
	["Ice", "#f0fbff", "#8fd8ff", 20, "glow"],
	["Lavender", "#f6f0ff", "#b79cff", 20, "dream"],
	["Candle", "#fff3e0", "#ff9d3c", 16, "fade"],
];

const LATIN = [
	"Italianno", "Great Vibes", "Pinyon Script", "Tangerine", "Monsieur La Doulaise", "Mrs Saint Delafield",
	"Imperial Script", "Corinthia", "Ballet", "Whisper", "Mea Culpa", "Lavishly Yours", "Ephesis", "Birthstone",
	"Allura", "Parisienne", "Petit Formal Script", "Herr Von Muellerhoff", "Island Moments", "Love Light",
];

const ARABIC = [
	"Aref Ruqaa", "Aref Ruqaa Ink", "Ruwudu", "Noto Nastaliq Urdu", "Gulzar", "Reem Kufi Ink", "Amiri",
	"Katibeh", "Alkalami", "Vibes", "Blaka Ink", "Marhey",
];

const slug = (font: string) => font.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export const LYRICS_TEXT_PRESETS: TextPreset[] = [];

const add = (font: string, look: (typeof LOOKS)[number], sample: string, arabic: boolean) => {
	const [name, color, glowColor, glowSize, style] = look;
	LYRICS_TEXT_PRESETS.push({
		id: `lyrics-${slug(font)}-${slug(name)}`,
		name: `${name} · ${font}`,
		group: "lyrics",
		sample,
		params: {
			fontFamily: font,
			fontSize: arabic ? 12 : 14,
			fontWeight: "normal",
			fontStyle: "normal",
			color,
			"glow.enabled": true,
			"glow.color": glowColor,
			"glow.size": glowSize,
			"stroke.width": 0,
			...NO_BOX,
			...NO_SHADOW,
		},
		letterAnim: { style, speed: 1, out: true, by: "word" },
	});
};

LATIN.forEach((font, i) => {
	add(font, LOOKS[i % LOOKS.length], "under the silver sky", false);
	add(font, LOOKS[(i + 3) % LOOKS.length], "stay with me tonight", false);
});
ARABIC.forEach((font, i) => {
	add(font, LOOKS[i % LOOKS.length], "وتبقى أنت قمري", true);
	add(font, LOOKS[(i + 2) % LOOKS.length], "والليل يحكي عنك", true);
});
