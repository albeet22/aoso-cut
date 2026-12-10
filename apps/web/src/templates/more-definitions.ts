// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * More templates: one plan builder with a style per theme (cut length,
 * transitions, movement, effect, title and ending styles, sounds), each in a
 * wide (16:9) and a tall (9:16) version.
 */
import type { ProjectTemplate, TemplateClip, TemplatePlan } from "./definitions";

export interface Theme {
	id: string;
	name: string;
	hint: string;
	seconds: number;
	transitions: string[];
	loops: string[];
	fx?: { type: string; amount: number };
	title: { preset: string; text: string };
	ending: { preset: string; text: string };
	/** Sound at the start, and on every cut (optional). */
	open?: string;
	cut?: string;
}

const THEMES: Theme[] = [
	{ id: "travel", name: "Travel diary", hint: "Sunny looks, slides and a place title", seconds: 2.6, transitions: ["push-smooth-left", "whip-pan", "zoom-in"], loops: ["loop-pan", "loop-zoom-slow"], fx: { type: "light-leak", amount: 0.35 }, title: { preset: "gen-outline-bebas-neue", text: "ADVENTURE" }, ending: { preset: "elegant", text: "See you on the next trip" }, open: "whoosh-medium-airy-lr", cut: "whoosh-fast-airy-lr" },
	{ id: "wedding", name: "Wedding", hint: "Slow dissolves, soft glow, elegant text", seconds: 3.6, transitions: ["dissolve", "blur-dissolve", "soft-wipe-right"], loops: ["loop-zoom-slow"], fx: { type: "dreamy", amount: 0.3 }, title: { preset: "gen-gold-great-vibes", text: "Forever" }, ending: { preset: "gen-elegant-playfair-display", text: "Thank you for sharing our day" } },
	{ id: "birthday", name: "Birthday party", hint: "Colourful pops, confetti and a big title", seconds: 2, transitions: ["shape-burst", "zoom-punch", "circle"], loops: ["loop-pulse"], fx: { type: "confetti", amount: 0.4 }, title: { preset: "comic-burst", text: "HAPPY BIRTHDAY!" }, ending: { preset: "bubble", text: "Make a wish!" }, open: "fanfare-ta-da", cut: "pop-3" },
	{ id: "sports", name: "Sports highlights", hint: "Fast cuts, impacts and shake", seconds: 1.2, transitions: ["whip-pan", "glitch", "zoom-blur"], loops: ["loop-zoom-slow"], fx: { type: "directional-blur", amount: 0.15 }, title: { preset: "gen-outline-anton", text: "GAME DAY" }, ending: { preset: "gen-sticker-anton", text: "WHAT A GAME" }, open: "hit-3", cut: "hit-7" },
	{ id: "food", name: "Food & recipe", hint: "Warm look, tidy cuts, step captions", seconds: 2.4, transitions: ["push-smooth-up", "dissolve", "cover-left"], loops: ["loop-zoom-slow"], fx: { type: "vignette", amount: 0.3 }, title: { preset: "gen-label-poppins", text: "Today's recipe" }, ending: { preset: "caption-box", text: "Enjoy your meal!" }, cut: "pop-1" },
	{ id: "fashion", name: "Fashion lookbook", hint: "Flashes, strobe and bold type", seconds: 1.5, transitions: ["light-flash", "flash-black", "stretch-v"], loops: ["loop-zoom-slow"], fx: { type: "film-grain", amount: 0.3 }, title: { preset: "gen-elegant-cinzel", text: "NEW COLLECTION" }, ending: { preset: "cinematic", text: "SHOP NOW" }, cut: "shutter-1" },
	{ id: "gaming", name: "Gaming clip", hint: "Glitches, neon and game sounds", seconds: 1.6, transitions: ["glitch", "tiles-random-6", "rgb-split"].filter((t) => t !== "rgb-split"), loops: ["loop-shake"], fx: { type: "scanlines", amount: 0.25 }, title: { preset: "gaming", text: "GG EZ" }, ending: { preset: "gen-neon-orbitron-0", text: "FOLLOW FOR MORE" }, open: "chip-game-start", cut: "laser-2" },
	{ id: "vlog", name: "Daily vlog", hint: "Clean cuts with captions", seconds: 2.2, transitions: ["dissolve", "push-smooth-left", "cover-up"], loops: ["loop-zoom-slow", "loop-pan"], title: { preset: "gen-caption-montserrat", text: "A day in my life" }, ending: { preset: "caption-classic", text: "Thanks for watching" }, cut: "swipe" },
	{ id: "property", name: "Property tour", hint: "Slow glides, clean labels", seconds: 3.2, transitions: ["soft-wipe-left", "dissolve", "uncover-right"], loops: ["loop-pan"], title: { preset: "gen-label-inter", text: "For sale" }, ending: { preset: "gen-label-oswald", text: "Book a viewing" } },
	{ id: "product", name: "Product showcase", hint: "Clean zooms, punchy text and sale tag", seconds: 1.8, transitions: ["zoom-punch", "shape-spin-square", "push-smooth-up"], loops: ["loop-pulse"], title: { preset: "yellow-punch", text: "NEW ARRIVAL" }, ending: { preset: "gen-sticker-titan-one", text: "ORDER NOW" }, open: "riser-1s-bright", cut: "click-2" },
	{ id: "memories", name: "Memories", hint: "Vintage film look and slow fades", seconds: 3.2, transitions: ["dissolve", "dip-black", "blur-dissolve"], loops: ["loop-zoom-slow"], fx: { type: "eight-mm", amount: 0.6 }, title: { preset: "handwritten", text: "Good times" }, ending: { preset: "handwritten", text: "To be continued…" } },
	{ id: "ramadan", name: "Ramadan Kareem", hint: "Gold, soft light and Arabic titles", seconds: 3, transitions: ["dissolve", "shape-star-8", "soft-wipe-down"], loops: ["loop-zoom-slow"], fx: { type: "glow", amount: 0.25 }, title: { preset: "ar-gold-3d", text: "رمضان كريم" }, ending: { preset: "ar-gold", text: "كل عام وأنتم بخير" }, open: "arp-sparkle-bell" },
	{ id: "eid", name: "Eid greetings", hint: "Festive colours with Arabic text", seconds: 2.6, transitions: ["shape-burst", "dissolve", "circle"], loops: ["loop-pulse", "loop-zoom-slow"], fx: { type: "sparkles", amount: 0.35 }, title: { preset: "ar-gold-3d", text: "عيد مبارك" }, ending: { preset: "ar-title", text: "عساكم من عواده" }, open: "fanfare-victory" },
	{ id: "graduation", name: "Graduation", hint: "Proud title, confetti and fanfare", seconds: 2.6, transitions: ["dissolve", "zoom-in", "shape-burst"], loops: ["loop-zoom-slow"], title: { preset: "gen-gold-cinzel", text: "CLASS OF 2026" }, ending: { preset: "ar-title", text: "ألف مبروك" }, open: "fanfare-victory" },
	{ id: "fitness", name: "Workout", hint: "Fast cuts, beats and bold counters", seconds: 1.1, transitions: ["whip-pan", "zoom-punch", "flash-black"], loops: ["loop-shake"], title: { preset: "gen-outline-bungee", text: "NO EXCUSES" }, ending: { preset: "gen-outline-russo-one", text: "TRAIN HARD" }, open: "beat-128-four-floor", cut: "kick-3" },
	{ id: "nature", name: "Nature", hint: "Calm dissolves and wide slow moves", seconds: 3.6, transitions: ["dissolve", "soft-wipe-right", "blur-dissolve"], loops: ["loop-pan", "loop-zoom-slow"], title: { preset: "gen-elegant-lora", text: "Wild & Free" }, ending: { preset: "gen-elegant-lora", text: "Protect what you love" }, open: "bird-1" },
	{ id: "party", name: "Party night", hint: "Neon, disco lights and strobes", seconds: 1.3, transitions: ["light-flash", "dip-purple", "spin-90"], loops: ["loop-pulse"], fx: { type: "disco", amount: 0.4 }, title: { preset: "gen-neon-monoton-0", text: "PARTY" }, ending: { preset: "neon-pink", text: "SEE YOU NEXT TIME" }, open: "beat-128-four-floor" },
	{ id: "news", name: "News report", hint: "Lower third, wipes and stings", seconds: 3, transitions: ["hard-wipe-left", "push-smooth-left", "dissolve"], loops: ["loop-zoom-slow"], title: { preset: "gen-label-oswald", text: "BREAKING" }, ending: { preset: "caption-white-box", text: "Stay tuned" }, open: "riser-1s-dark", cut: "whoosh-quick-dark-lr" },
	{ id: "tutorial", name: "How-to steps", hint: "Clear step captions and soft cuts", seconds: 3, transitions: ["push-smooth-left", "cover-left", "dissolve"], loops: ["loop-zoom-slow"], title: { preset: "gen-label-montserrat", text: "Step by step" }, ending: { preset: "caption-highlight", text: "Now you try!" }, cut: "notify-1-bell" },
	{ id: "pets", name: "Cute pets", hint: "Bouncy cuts, hearts and fun sounds", seconds: 1.8, transitions: ["shape-cloud", "elastic-slide", "circle"], loops: ["loop-jelly", "loop-bounce"], fx: { type: "hearts", amount: 0.35 }, title: { preset: "bubble", text: "Meet my buddy" }, ending: { preset: "comic-burst", text: "SO CUTE!" }, cut: "pop-5" },
];

type Shape = "wide" | "tall" | "square";

function plan(theme: Theme, count: number, shape: Shape): TemplatePlan {
	const tall = shape !== "wide";
	const n = Math.max(3, Math.min(20, count));
	const clips: TemplateClip[] = Array.from({ length: n }, (_, i) => ({
		media: i,
		seconds: theme.seconds,
		transition: i > 0 ? { type: theme.transitions[i % theme.transitions.length], duration: Math.min(0.8, theme.seconds * 0.35) } : undefined,
		motion: { loop: { type: theme.loops[i % theme.loops.length], speed: 1 } },
		...(theme.fx && i % 2 === 0 ? { fx: [{ ...theme.fx, enabled: true }] } : {}),
	}));
	const total = n * theme.seconds;
	const titleLength = Math.min(2.6, total * 0.4);
	const endLength = Math.min(2.4, total * 0.35);
	return {
		canvas: shape === "tall" ? { width: 1080, height: 1920 } : shape === "square" ? { width: 1080, height: 1080 } : { width: 1920, height: 1080 },
		clips,
		texts: [
			{ preset: theme.title.preset, content: theme.title.text, start: 0.2, seconds: titleLength, y: shape === "tall" ? 0.3 : shape === "square" ? 0.35 : 0.5, motion: { in: { type: "in-pop", duration: 0.45 }, out: { type: "out-fade", duration: 0.4 } } },
			{ preset: theme.ending.preset, content: theme.ending.text, start: total - endLength, seconds: endLength, y: 0.5, motion: { in: { type: "in-fade", duration: 0.6 } } },
		],
		sounds: [
			...(theme.open ? [{ id: theme.open, start: 0 }] : []),
			...(theme.cut ? Array.from({ length: n - 1 }, (_, i) => ({ id: theme.cut as string, start: Math.max(0, (i + 1) * theme.seconds - 0.25) })) : []),
		],
	};
}

const SHAPE_LABEL: Record<Shape, string> = { wide: "", tall: " · 9:16", square: " · 1:1" };

/** Each theme as a wide (16:9), tall (9:16) and square (1:1) template. */
export function themeTemplates(themes: Theme[]): ProjectTemplate[] {
	return themes.flatMap((theme) =>
		(["wide", "tall", "square"] as const).map((shape) => ({
			id: `theme-${theme.id}-${shape}`,
			name: `${theme.name}${SHAPE_LABEL[shape]}`,
			hint: theme.hint,
			min: 3,
			max: 20,
			build: (count: number) => plan(theme, count, shape),
		})),
	);
}

export const MORE_TEMPLATES: ProjectTemplate[] = themeTemplates(THEMES);
