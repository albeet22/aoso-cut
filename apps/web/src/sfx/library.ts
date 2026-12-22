// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Built-in sound effects, all synthesised (see ./synth.ts). */
import {
	buffer,
	declick,
	env,
	filter,
	makeRandom,
	mono,
	noise,
	normalize,
	pan,
	room,
	SFX_RATE,
	sweepFilter,
	tone,
} from "./synth";
import { MORE_SFX } from "./more";
import { EXTRA_SFX } from "./extra";

export type SfxCategory = "transitions" | "ui" | "funny" | "impacts" | "game" | "everyday" | "drums" | "musical" | "scifi" | "nature";

export interface SfxDefinition {
	id: string;
	name: string;
	category: SfxCategory;
	keywords: string[];
	render: () => Float32Array[];
}

export const SFX_CATEGORIES: Array<{ key: SfxCategory; title: string }> = [
	{ key: "transitions", title: "Whooshes & risers" },
	{ key: "impacts", title: "Hits & booms" },
	{ key: "ui", title: "Pops & notifications" },
	{ key: "funny", title: "Funny" },
	{ key: "game", title: "Game & retro" },
	{ key: "everyday", title: "Everyday" },
	{ key: "drums", title: "Drums & beats" },
	{ key: "musical", title: "Musical stingers" },
	{ key: "scifi", title: "Sci-fi & tech" },
	{ key: "nature", title: "Nature & weather" },
];

const done = (channels: Float32Array[]) => normalize(declick(channels));

function whoosh(seconds: number, from: number, to: number, seed: number, panFrom = -0.8, panTo = 0.8) {
	const out = buffer(seconds);
	noise(out, { seconds, gain: env.swell, seed });
	sweepFilter(out, "lowpass", (t) => from * (to / from) ** t, 1.4);
	return pan(out, (t) => panFrom + (panTo - panFrom) * t);
}

function chime(notes: number[], step: number, ring: number, wave: "sine" | "triangle" = "sine") {
	const out = buffer(step * notes.length + ring);
	notes.forEach((f, i) => {
		tone(out, { start: i * step, seconds: ring, freq: f, gain: env.attackDecay(0.01, 6), wave });
		tone(out, { start: i * step, seconds: ring * 0.6, freq: f * 2.01, gain: (t) => 0.25 * Math.exp(-t * 9) });
	});
	return out;
}

export const SFX_LIBRARY: SfxDefinition[] = [
	// ------------------------------------------------------------ whooshes & risers
	{
		id: "whoosh",
		name: "Whoosh",
		category: "transitions",
		keywords: ["whoosh", "swish", "transition", "fast"],
		render: () => done(whoosh(0.7, 400, 6000, 11)),
	},
	{
		id: "whoosh-deep",
		name: "Deep whoosh",
		category: "transitions",
		keywords: ["whoosh", "deep", "bass", "transition"],
		render: () => {
			const [l, r] = whoosh(1.1, 150, 1800, 12, 0.6, -0.6);
			tone(l, { seconds: 1.1, freq: (t) => 50 + 40 * t, gain: (t) => 0.4 * Math.sin(Math.PI * t) ** 2 });
			tone(r, { seconds: 1.1, freq: (t) => 50 + 40 * t, gain: (t) => 0.4 * Math.sin(Math.PI * t) ** 2 });
			return done([l, r]);
		},
	},
	{
		id: "swipe",
		name: "Quick swipe",
		category: "transitions",
		keywords: ["swipe", "swoosh", "short", "slide"],
		render: () => done(whoosh(0.32, 1500, 9000, 13)),
	},
	{
		id: "riser",
		name: "Riser",
		category: "transitions",
		keywords: ["riser", "build", "tension", "up", "uplifter"],
		render: () => {
			const seconds = 2.4;
			const out = buffer(seconds);
			noise(out, { seconds, gain: (t) => 0.5 * t ** 2, seed: 21 });
			sweepFilter(out, "lowpass", (t) => 300 * 40 ** t, 2);
			for (const detune of [0, 0.7, -0.6]) {
				tone(out, { seconds, freq: (t) => 220 * 4 ** t + detune, gain: (t) => 0.18 * t ** 1.5, wave: "saw" });
			}
			filter(out, "lowpass", 7000);
			return done(pan(out, () => 0));
		},
	},
	{
		id: "downlifter",
		name: "Downlifter",
		category: "transitions",
		keywords: ["down", "drop", "fall", "downlifter", "sweep"],
		render: () => {
			const seconds = 1.8;
			const out = buffer(seconds);
			noise(out, { seconds, gain: (t) => 0.6 * (1 - t) ** 1.5, seed: 22 });
			sweepFilter(out, "lowpass", (t) => 9000 * (1 / 40) ** t, 1.6);
			tone(out, { seconds, freq: (t) => 900 * (1 / 8) ** t, gain: (t) => 0.25 * (1 - t), wave: "triangle" });
			return done(mono(room(out, 0.3)));
		},
	},
	{
		id: "reverse-swell",
		name: "Reverse swell",
		category: "transitions",
		keywords: ["reverse", "swell", "suck", "build"],
		render: () => {
			const seconds = 1.5;
			const out = buffer(seconds);
			for (const f of [220, 277, 330, 440]) {
				tone(out, { seconds, freq: f, gain: (t) => 0.2 * t ** 3, wave: "triangle" });
			}
			noise(out, { seconds, gain: (t) => 0.25 * t ** 4, seed: 23 });
			filter(out, "lowpass", 5000);
			return done(mono(room(out, 0.4, 1.4)));
		},
	},
	// ------------------------------------------------------------ hits & booms
	{
		id: "boom",
		name: "Cinematic boom",
		category: "impacts",
		keywords: ["boom", "impact", "trailer", "bass", "hit"],
		render: () => {
			const seconds = 2.2;
			const out = buffer(seconds);
			tone(out, { seconds, freq: (t) => 70 * Math.exp(-t * 2.2) + 32, gain: env.attackDecay(0.005, 3.2) });
			noise(out, { seconds: 0.5, gain: (t) => 0.7 * Math.exp(-t * 9), seed: 31 });
			filter(out, "lowpass", 2500);
			return done(mono(room(out, 0.35, 1.8)));
		},
	},
	{
		id: "punch",
		name: "Punch",
		category: "impacts",
		keywords: ["punch", "hit", "fight", "smack"],
		render: () => {
			const seconds = 0.35;
			const out = buffer(seconds);
			tone(out, { seconds, freq: (t) => 160 * Math.exp(-t * 6) + 50, gain: env.attackDecay(0.002, 10) });
			noise(out, { seconds: 0.08, gain: (t) => 0.8 * (1 - t), seed: 32 });
			filter(out, "lowpass", 3500);
			return done(mono(out));
		},
	},
	{
		id: "thud",
		name: "Thud",
		category: "impacts",
		keywords: ["thud", "fall", "drop", "body", "heavy"],
		render: () => {
			const seconds = 0.6;
			const out = buffer(seconds);
			tone(out, { seconds, freq: (t) => 90 * Math.exp(-t * 3) + 40, gain: env.attackDecay(0.003, 7) });
			noise(out, { seconds: 0.15, gain: (t) => 0.4 * (1 - t), seed: 33 });
			filter(out, "lowpass", 900);
			return done(mono(out));
		},
	},
	{
		id: "glass",
		name: "Glass break",
		category: "impacts",
		keywords: ["glass", "break", "shatter", "crash"],
		render: () => {
			const seconds = 1.4;
			const out = buffer(seconds);
			noise(out, { seconds: 0.25, gain: (t) => Math.exp(-t * 8), seed: 34 });
			filter(out, "highpass", 2500);
			const random = makeRandom(35);
			for (let i = 0; i < 24; i++) {
				const start = 0.02 + Math.abs(random()) * 0.9;
				const f = 3000 + Math.abs(random()) * 5000;
				tone(out, { start, seconds: 0.25, freq: f, gain: (t) => 0.18 * Math.exp(-t * 14) });
			}
			return done(pan(room(out, 0.2), () => 0));
		},
	},
	{
		id: "dramatic-hit",
		name: "Dramatic hit",
		category: "impacts",
		keywords: ["dramatic", "suspense", "sting", "reveal"],
		render: () => {
			const seconds = 2.6;
			const out = buffer(seconds);
			for (const f of [55, 82.4, 110, 116.5]) {
				tone(out, { seconds, freq: f, gain: env.attackDecay(0.01, 2.2), wave: "saw" });
			}
			noise(out, { seconds: 0.3, gain: (t) => 0.5 * Math.exp(-t * 10), seed: 36 });
			filter(out, "lowpass", 1800);
			return done(mono(room(out, 0.45, 2)));
		},
	},
	// ------------------------------------------------------------ pops & notifications
	{
		id: "pop",
		name: "Pop sound",
		category: "ui",
		keywords: ["pop", "bubble", "appear", "click"],
		render: () => {
			const out = buffer(0.15);
			tone(out, { seconds: 0.15, freq: (t) => 300 + 900 * t, gain: env.attackDecay(0.02, 18) });
			return done(mono(out));
		},
	},
	{
		id: "click",
		name: "Click",
		category: "ui",
		keywords: ["click", "tap", "button", "mouse"],
		render: () => {
			const out = buffer(0.06);
			noise(out, { seconds: 0.015, gain: (t) => 1 - t, seed: 41 });
			tone(out, { seconds: 0.05, freq: 2200, gain: (t) => 0.5 * Math.exp(-t * 30) });
			filter(out, "highpass", 800);
			return done(mono(out));
		},
	},
	{
		id: "ding",
		name: "Ding",
		category: "ui",
		keywords: ["ding", "bell", "correct", "right", "notification"],
		render: () => done(mono(chime([1318.5], 0, 1.2))),
	},
	{
		id: "notification",
		name: "Notification",
		category: "ui",
		keywords: ["notification", "message", "alert", "phone"],
		render: () => done(mono(chime([880, 1318.5], 0.11, 0.6))),
	},
	{
		id: "success",
		name: "Success",
		category: "ui",
		keywords: ["success", "win", "complete", "level up", "correct"],
		render: () => done(mono(room(chime([523.3, 659.3, 784, 1046.5], 0.09, 0.8, "triangle"), 0.2))),
	},
	{
		id: "error",
		name: "Buzzer",
		category: "ui",
		keywords: ["error", "wrong", "fail", "buzzer", "no"],
		render: () => {
			const out = buffer(0.55);
			tone(out, { seconds: 0.22, freq: 196, gain: 0.5, wave: "square" });
			tone(out, { start: 0.25, seconds: 0.3, freq: 147, gain: env.fadeOut(0.6), wave: "square" });
			filter(out, "lowpass", 2200);
			return done(mono(out));
		},
	},
	{
		id: "sparkle",
		name: "Sparkle",
		category: "ui",
		keywords: ["sparkle", "magic", "shine", "twinkle", "glitter"],
		render: () => {
			const out = buffer(1.2);
			const random = makeRandom(43);
			for (let i = 0; i < 14; i++) {
				const f = 2000 + Math.abs(random()) * 3500;
				tone(out, { start: i * 0.05, seconds: 0.45, freq: f, gain: (t) => 0.3 * Math.exp(-t * 7) });
			}
			return done(pan(room(out, 0.3), (t) => -0.7 + 1.4 * t));
		},
	},
	// ------------------------------------------------------------ funny
	{
		id: "boing",
		name: "Boing",
		category: "funny",
		keywords: ["boing", "spring", "jump", "bounce", "cartoon"],
		render: () => {
			const out = buffer(0.7);
			tone(out, {
				seconds: 0.7,
				freq: (t) => 180 + 220 * t + 40 * Math.sin(t * 2 * Math.PI * 14) * (1 - t),
				gain: env.attackDecay(0.01, 4),
				wave: "triangle",
			});
			return done(mono(out));
		},
	},
	{
		id: "slide-up",
		name: "Slide whistle up",
		category: "funny",
		keywords: ["slide", "whistle", "up", "cartoon", "rise"],
		render: () => {
			const out = buffer(0.8);
			tone(out, { seconds: 0.8, freq: (t) => 500 * 3 ** t * (1 + 0.01 * Math.sin(t * 60)), gain: env.swell });
			return done(mono(out));
		},
	},
	{
		id: "slide-down",
		name: "Slide whistle down",
		category: "funny",
		keywords: ["slide", "whistle", "down", "cartoon", "fall"],
		render: () => {
			const out = buffer(0.8);
			tone(out, { seconds: 0.8, freq: (t) => 1500 / 3 ** t * (1 + 0.01 * Math.sin(t * 60)), gain: env.swell });
			return done(mono(out));
		},
	},
	{
		id: "sad-trombone",
		name: "Sad horn",
		category: "funny",
		keywords: ["sad", "fail", "trombone", "lose", "wah wah"],
		render: () => {
			const notes = [311, 293.7, 277.2, 261.6];
			const out = buffer(2.2);
			notes.forEach((f, i) => {
				const last = i === notes.length - 1;
				tone(out, {
					start: i * 0.42,
					seconds: last ? 1 : 0.4,
					freq: (t) => f * (last ? 1 + 0.015 * Math.sin(t * 40) : 1),
					gain: last ? env.fadeOut(0.5) : env.swell,
					wave: "saw",
				});
			});
			filter(out, "lowpass", 1400);
			return done(mono(out));
		},
	},
	{
		id: "rimshot",
		name: "Rimshot",
		category: "funny",
		keywords: ["rimshot", "joke", "badum", "drum", "punchline"],
		render: () => {
			const out = buffer(1.3);
			for (const start of [0, 0.18]) {
				tone(out, { start, seconds: 0.2, freq: (t) => 180 - 60 * t, gain: env.decay(14) });
				noise(out, { start, seconds: 0.08, gain: (t) => 0.3 * (1 - t), seed: 51 + start * 10 });
			}
			const cymbal = buffer(1.3);
			noise(cymbal, { start: 0.4, seconds: 0.9, gain: (t) => 0.6 * Math.exp(-t * 4), seed: 53 });
			filter(cymbal, "highpass", 5000);
			for (let i = 0; i < out.length; i++) out[i] += cymbal[i];
			return done(mono(out));
		},
	},
	{
		id: "tada",
		name: "Ta-da",
		category: "funny",
		keywords: ["tada", "reveal", "fanfare", "surprise"],
		render: () => {
			const out = buffer(1.4);
			for (const f of [392, 493.9, 587.3]) tone(out, { seconds: 0.12, freq: f, gain: 0.25, wave: "saw" });
			for (const f of [523.3, 659.3, 784, 1046.5]) {
				tone(out, { start: 0.16, seconds: 1.2, freq: f, gain: env.attackDecay(0.02, 2.5), wave: "saw" });
			}
			filter(out, "lowpass", 3500);
			return done(mono(room(out, 0.25)));
		},
	},
	// ------------------------------------------------------------ game & retro
	{
		id: "coin",
		name: "Coin",
		category: "game",
		keywords: ["coin", "collect", "8bit", "money", "game"],
		render: () => {
			const out = buffer(0.45);
			tone(out, { seconds: 0.07, freq: 988, gain: 0.35, wave: "square" });
			tone(out, { start: 0.07, seconds: 0.38, freq: 1319, gain: env.decay(5), wave: "square" });
			return done(mono(out));
		},
	},
	{
		id: "jump",
		name: "Jump",
		category: "game",
		keywords: ["jump", "8bit", "game", "hop"],
		render: () => {
			const out = buffer(0.3);
			tone(out, { seconds: 0.3, freq: (t) => 250 + 700 * t, gain: env.fadeOut(0.5), wave: "square" });
			return done(mono(out));
		},
	},
	{
		id: "power-up",
		name: "Power-up",
		category: "game",
		keywords: ["power", "up", "level", "bonus", "8bit"],
		render: () => {
			const out = buffer(0.9);
			const notes = [392, 523.3, 659.3, 784, 1046.5, 1318.5];
			notes.forEach((f, i) => tone(out, { start: i * 0.08, seconds: 0.1, freq: f, gain: 0.3, wave: "square" }));
			tone(out, { start: 0.48, seconds: 0.4, freq: (t) => 1046.5 * (1 + 0.03 * Math.sin(t * 90)), gain: env.fadeOut(0.3), wave: "square" });
			return done(mono(out));
		},
	},
	{
		id: "laser",
		name: "Laser",
		category: "game",
		keywords: ["laser", "shoot", "zap", "sci-fi", "pew"],
		render: () => {
			const out = buffer(0.35);
			tone(out, { seconds: 0.35, freq: (t) => 1800 * (1 / 6) ** t, gain: env.decay(5), wave: "saw" });
			filter(out, "lowpass", 6000);
			return done(mono(out));
		},
	},
	{
		id: "glitch",
		name: "Glitch",
		category: "game",
		keywords: ["glitch", "digital", "error", "static", "data"],
		render: () => {
			const out = buffer(0.6);
			const random = makeRandom(61);
			for (let i = 0; i < 10; i++) {
				const start = Math.abs(random()) * 0.5;
				const f = 200 + Math.abs(random()) * 3000;
				tone(out, { start, seconds: 0.04, freq: f, gain: 0.4, wave: "square" });
				noise(out, { start: start + 0.02, seconds: 0.03, gain: 0.3, seed: 62 + i });
			}
			return done(pan(out, (t) => Math.sin(t * 40) * 0.7));
		},
	},
	// ------------------------------------------------------------ everyday
	{
		id: "camera",
		name: "Camera shutter",
		category: "everyday",
		keywords: ["camera", "shutter", "photo", "snap"],
		render: () => {
			const out = buffer(0.35);
			for (const start of [0, 0.12]) {
				noise(out, { start, seconds: 0.05, gain: (t) => 1 - t, seed: 71 + start * 10 });
				tone(out, { start, seconds: 0.06, freq: 1200, gain: (t) => 0.3 * (1 - t) });
			}
			filter(out, "highpass", 1200);
			return done(mono(out));
		},
	},
	{
		id: "typing",
		name: "Typing",
		category: "everyday",
		keywords: ["typing", "keyboard", "type", "computer", "text"],
		render: () => {
			const out = buffer(1.6);
			const random = makeRandom(72);
			let t = 0.02;
			while (t < 1.5) {
				noise(out, { start: t, seconds: 0.018, gain: (x) => 0.8 * (1 - x), seed: Math.round(t * 1000) });
				tone(out, { start: t, seconds: 0.02, freq: 1800 + random() * 400, gain: (x) => 0.2 * (1 - x) });
				t += 0.07 + Math.abs(random()) * 0.09;
			}
			filter(out, "highpass", 900);
			return done(mono(out));
		},
	},
	{
		id: "clock",
		name: "Clock ticking",
		category: "everyday",
		keywords: ["clock", "tick", "time", "countdown", "waiting"],
		render: () => {
			const out = buffer(4);
			for (let i = 0; i < 8; i++) {
				tone(out, { start: i * 0.5, seconds: 0.03, freq: i % 2 ? 2400 : 2000, gain: (t) => 0.6 * (1 - t) });
				noise(out, { start: i * 0.5, seconds: 0.01, gain: 0.3, seed: 80 + i });
			}
			filter(out, "highpass", 1000);
			return done(mono(out));
		},
	},
	{
		id: "heartbeat",
		name: "Heartbeat",
		category: "everyday",
		keywords: ["heart", "beat", "pulse", "tension", "horror"],
		render: () => {
			const out = buffer(2.4);
			for (let i = 0; i < 3; i++) {
				for (const [offset, level] of [
					[0, 1],
					[0.22, 0.7],
				] as const) {
					tone(out, {
						start: i * 0.8 + offset,
						seconds: 0.18,
						freq: (t) => 60 - 20 * t,
						gain: (t) => level * Math.exp(-t * 8),
					});
				}
			}
			filter(out, "lowpass", 300);
			return done(mono(out));
		},
	},
	{
		id: "applause",
		name: "Applause",
		category: "everyday",
		keywords: ["applause", "clap", "crowd", "cheer", "bravo"],
		render: () => {
			const seconds = 3;
			const out = buffer(seconds);
			const random = makeRandom(91);
			for (let i = 0; i < 260; i++) {
				const start = Math.abs(random()) * (seconds - 0.1);
				const level = 0.25 * Math.sin((Math.PI * start) / seconds) + 0.1;
				noise(out, { start, seconds: 0.02, gain: (t) => level * (1 - t), seed: 100 + i });
			}
			filter(out, "peaking", 1500, 0.8, 4);
			filter(out, "highpass", 400);
			return done(pan(room(out, 0.3), () => 0));
		},
	},
	{
		id: "cash",
		name: "Cash register",
		category: "everyday",
		keywords: ["cash", "money", "register", "sale", "ka-ching"],
		render: () => {
			const out = buffer(1.2);
			noise(out, { seconds: 0.12, gain: (t) => 0.5 * (1 - t), seed: 95 });
			filter(out, "highpass", 2000);
			const bell = chime([2093, 2637], 0.05, 1);
			for (let i = 0; i < bell.length && i + Math.round(0.1 * SFX_RATE) < out.length; i++) {
				out[i + Math.round(0.1 * SFX_RATE)] += bell[i] * 0.6;
			}
			return done(mono(out));
		},
	},
];

SFX_LIBRARY.push(...(MORE_SFX as SfxDefinition[]));
SFX_LIBRARY.push(...(EXTRA_SFX as SfxDefinition[]));

const byId = new Map(SFX_LIBRARY.map((s) => [s.id, s]));

export function getSfx(id: string): SfxDefinition | null {
	return byId.get(id) ?? null;
}

const rendered = new Map<string, Float32Array[]>();
/** Sounds kept in memory; older ones are made again when needed. */
const CACHE_LIMIT = 48;
const lengths = new Map<string, number>();

/** The sound's samples (stereo, SFX_RATE), made once and cached. */
export function renderSfx(id: string): Float32Array[] | null {
	const hit = rendered.get(id);
	if (hit) {
		// Most recently used goes to the end.
		rendered.delete(id);
		rendered.set(id, hit);
		return hit;
	}
	const def = getSfx(id);
	if (!def) return null;
	const channels = def.render();
	rendered.set(id, channels);
	lengths.set(id, channels[0].length / SFX_RATE);
	while (rendered.size > CACHE_LIMIT) {
		const oldest = rendered.keys().next().value;
		if (oldest === undefined) break;
		rendered.delete(oldest);
	}
	return channels;
}

/** The length in seconds if the sound has been made already, without making it. */
export function knownSfxSeconds(id: string): number | null {
	return lengths.get(id) ?? null;
}
