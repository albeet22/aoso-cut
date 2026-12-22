// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The larger sound library: families of synthesised sounds, each made from
 * a few parameters (pitch, length, direction, timbre), so every entry is a
 * distinct sound. Nothing here is sampled from recordings.
 */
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
	type Wave,
} from "./synth";

export type MoreCategory = "drums" | "musical" | "scifi" | "nature";

export interface MoreSfx {
	id: string;
	name: string;
	category: "transitions" | "ui" | "funny" | "impacts" | "game" | "everyday" | MoreCategory;
	keywords: string[];
	render: () => Float32Array[];
}

const done = (channels: Float32Array[]) => normalize(declick(channels));
const st = (data: Float32Array) => pan(data, () => 0);
const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12);
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** Adds `src` into `out` at `at` seconds, scaled. */
function mix(out: Float32Array, src: Float32Array, at = 0, gain = 1) {
	const from = Math.round(at * SFX_RATE);
	for (let i = 0; i < src.length && from + i < out.length; i++) out[from + i] += src[i] * gain;
}

// ------------------------------------------------------------------ voices
function kick(pitch: number, punch: number, length = 0.6): Float32Array {
	const out = buffer(length);
	tone(out, { seconds: length, freq: (t) => pitch + pitch * 3 * Math.exp(-t * 30 * punch), gain: env.decay(5 + punch * 2) });
	noise(out, { seconds: 0.012, gain: (t) => 0.3 * (1 - t), seed: 3 });
	return out;
}

function snare(tone1: number, snap: number, seed: number): Float32Array {
	const out = buffer(0.45);
	tone(out, { seconds: 0.2, freq: (t) => tone1 * (1 + 0.3 * Math.exp(-t * 20)), gain: (t) => 0.6 * Math.exp(-t * 14) });
	const n = buffer(0.45);
	noise(n, { seconds: 0.45, gain: (t) => 0.7 * Math.exp(-t * (8 + snap * 6)), seed });
	filter(n, "highpass", 1200 + snap * 800);
	mix(out, n);
	return out;
}

function hat(open: boolean, bright: number, seed: number): Float32Array {
	const length = open ? 0.5 : 0.09;
	const out = buffer(length);
	noise(out, { seconds: length, gain: (t) => 0.8 * Math.exp(-t * (open ? 5 : 3)), seed });
	filter(out, "highpass", 6000 + bright * 2500, 0.9);
	return out;
}

function clap(spread: number, seed: number): Float32Array {
	const out = buffer(0.45);
	for (let k = 0; k < 4; k++) {
		const part = buffer(0.4);
		noise(part, { seconds: 0.4, gain: (t) => (k === 3 ? 0.8 : 0.5) * Math.exp(-t * (k === 3 ? 9 : 40)), seed: seed + k });
		mix(out, part, k * 0.011 * spread);
	}
	filter(out, "peaking", 1400, 1.2, 9);
	filter(out, "highpass", 700);
	return out;
}

function tom(pitch: number): Float32Array {
	const out = buffer(0.7);
	tone(out, { seconds: 0.7, freq: (t) => pitch * (1 + 0.6 * Math.exp(-t * 12)), gain: env.decay(6) });
	noise(out, { seconds: 0.03, gain: (t) => 0.2 * (1 - t), seed: 5 });
	return out;
}

/** A plucked / struck note made from a few partials. */
function note(freq: number, seconds: number, kind: "bell" | "pluck" | "piano" | "pad" | "marimba" | "glass", gain = 1): Float32Array {
	const out = buffer(seconds);
	const parts: Record<typeof kind, Array<[number, number, number]>> = {
		bell: [[1, 1, 3], [2.76, 0.5, 5], [5.4, 0.25, 8], [8.93, 0.12, 12]],
		pluck: [[1, 1, 7], [2, 0.5, 11], [3, 0.3, 15], [4, 0.15, 20]],
		piano: [[1, 1, 3.5], [2, 0.45, 5], [3, 0.25, 7], [4, 0.12, 9], [5, 0.06, 12]],
		pad: [[1, 1, 0], [2.005, 0.3, 0], [0.5, 0.4, 0]],
		marimba: [[1, 1, 9], [3.9, 0.35, 18], [10, 0.1, 35]],
		glass: [[1, 1, 2], [2.32, 0.6, 3], [4.25, 0.35, 4], [6.63, 0.2, 6]],
	};
	for (const [ratio, amp, decay] of parts[kind]) {
		tone(out, {
			seconds,
			freq: freq * ratio,
			gain: kind === "pad" ? (t: number) => gain * amp * 0.5 * Math.sin(Math.PI * t) : (t: number) => gain * amp * (t < 0.002 ? t / 0.002 : Math.exp(-t * decay)),
			wave: kind === "pad" ? "triangle" : "sine",
		});
	}
	return out;
}

// ------------------------------------------------------------------ families
const out: MoreSfx[] = [];
const add = (def: MoreSfx) => out.push(def);

// Whooshes: speed x direction x tone.
const SPEEDS: Array<[string, number]> = [["Fast", 0.28], ["Quick", 0.45], ["Medium", 0.7], ["Slow", 1.1], ["Long", 1.6]];
const COLOURS: Array<[string, number, number]> = [["airy", 1200, 12000], ["dark", 120, 1800], ["bright", 2500, 14000]];
SPEEDS.forEach(([speedName, seconds], i) => {
	COLOURS.forEach(([colour, from, to], j) => {
		for (const dir of [1, -1]) {
			add({
				id: `whoosh-${speedName.toLowerCase()}-${colour}-${dir > 0 ? "lr" : "rl"}`,
				name: `${speedName} ${colour} whoosh, ${dir > 0 ? "right" : "left"}`,
				category: "transitions",
				keywords: ["whoosh", "swoosh", "transition", speedName.toLowerCase(), colour, dir > 0 ? "right" : "left"],
				render: () => {
					const o = buffer(seconds);
					noise(o, { seconds, gain: env.swell, seed: 100 + i * 7 + j });
					sweepFilter(o, "lowpass", (t) => from * (to / from) ** Math.sin((Math.PI / 2) * t), 1.6);
					if (colour === "dark") tone(o, { seconds, freq: (t) => 60 + 50 * t, gain: (t) => 0.3 * Math.sin(Math.PI * t) ** 2 });
					return done(pan(o, (t) => dir * (-0.9 + 1.8 * t)));
				},
			});
		}
	});
});

// Risers and downlifters of different lengths.
for (const seconds of [1, 2, 3, 4]) {
	for (const [kind, bright] of [["bright", 1], ["dark", 0]] as const) {
		add({
			id: `riser-${seconds}s-${kind}`,
			name: `Riser ${seconds}s (${kind})`,
			category: "transitions",
			keywords: ["riser", "build", "tension", "up", kind],
			render: () => {
				const o = buffer(seconds);
				noise(o, { seconds, gain: (t) => 0.5 * t ** 2, seed: 200 + seconds });
				sweepFilter(o, "lowpass", (t) => (bright ? 400 : 150) * (bright ? 35 : 20) ** t, 2.2);
				for (const d of [0, 0.5, -0.4]) tone(o, { seconds, freq: (t) => (bright ? 260 : 110) * 4 ** t + d, gain: (t) => 0.15 * t ** 1.6, wave: "saw" });
				filter(o, "lowpass", bright ? 9000 : 3500);
				return done(st(o));
			},
		});
	}
	add({
		id: `downlifter-${seconds}s`,
		name: `Downlifter ${seconds}s`,
		category: "transitions",
		keywords: ["down", "drop", "fall", "downlifter"],
		render: () => {
			const o = buffer(seconds);
			noise(o, { seconds, gain: (t) => 0.6 * (1 - t) ** 1.5, seed: 220 + seconds });
			sweepFilter(o, "lowpass", (t) => 10000 * (1 / 50) ** t, 1.6);
			tone(o, { seconds, freq: (t) => 1000 * (1 / 10) ** t, gain: (t) => 0.2 * (1 - t), wave: "triangle" });
			return done(mono(room(o, 0.3)));
		},
	});
}
for (const [name, freq] of [["Sub drop", 70], ["Deep sub drop", 45], ["Bass drop", 100]] as const) {
	add({
		id: `subdrop-${freq}`,
		name,
		category: "transitions",
		keywords: ["sub", "drop", "bass", "808", "impact"],
		render: () => {
			const o = buffer(2.2);
			tone(o, { seconds: 2.2, freq: (t) => freq * 2.5 * Math.exp(-t * 3) + freq * 0.6, gain: (t) => (t < 0.01 ? t * 100 : Math.exp(-t * 1.8)) });
			return done(st(o));
		},
	});
}

// Impacts.
const HITS: Array<[string, number, number, number]> = [
	["Soft punch", 90, 1.5, 0.35], ["Deep thud", 60, 0.8, 0.5], ["Slam", 120, 2, 0.6], ["Body hit", 75, 1.2, 0.3],
	["Big hit", 50, 1, 0.9], ["Trailer hit", 40, 0.7, 1.4], ["Short hit", 140, 2.5, 0.2], ["Heavy hit", 55, 1.2, 1.1],
];
HITS.forEach(([name, pitch, punch, tail], i) => {
	add({
		id: `hit-${i + 1}`,
		name,
		category: "impacts",
		keywords: ["hit", "impact", "punch", "boom", name.toLowerCase()],
		render: () => {
			const o = buffer(0.4 + tail * 1.5);
			mix(o, kick(pitch, punch, 0.4 + tail));
			const n = buffer(0.5 + tail);
			noise(n, { seconds: 0.5 + tail, gain: (t) => 0.5 * Math.exp(-t * (10 / (tail + 0.2))), seed: 300 + i });
			filter(n, "lowpass", 2500 + i * 300);
			mix(o, n);
			return done(st(room(o, 0.15 + tail * 0.15, 1 + tail * 0.3)));
		},
	});
});
for (const [name, base, seed] of [["Metal hit", 310, 1], ["Metal clang", 180, 2], ["Bell hit", 520, 3], ["Anvil", 760, 4]] as const) {
	add({
		id: `metal-${seed}`,
		name,
		category: "impacts",
		keywords: ["metal", "clang", "hit", "impact"],
		render: () => {
			const o = buffer(2);
			for (const r of [1, 1.47, 2.09, 2.56, 3.18, 4.33]) tone(o, { seconds: 2, freq: base * r, gain: (t) => 0.25 * Math.exp(-t * (3 + r)) });
			noise(o, { seconds: 0.03, gain: (t) => 0.5 * (1 - t), seed });
			return done(st(room(o, 0.2)));
		},
	});
}
for (const [name, pitch] of [["Wood knock", 420], ["Wood block", 900], ["Low wood", 220]] as const) {
	add({
		id: `wood-${pitch}`,
		name,
		category: "impacts",
		keywords: ["wood", "knock", "block", "tap"],
		render: () => done(st(note(pitch, 0.4, "marimba"))),
	});
}

// Drums.
[45, 52, 60, 70].forEach((p, i) =>
	add({ id: `kick-${i + 1}`, name: `Kick ${i + 1}`, category: "drums", keywords: ["kick", "drum", "bass drum", "beat"], render: () => done(st(kick(p, 1 + i * 0.3))) }),
);
[180, 200, 230, 260].forEach((p, i) =>
	add({ id: `snare-${i + 1}`, name: `Snare ${i + 1}`, category: "drums", keywords: ["snare", "drum", "beat"], render: () => done(st(snare(p, i * 0.4, 400 + i))) }),
);
[0, 1, 2].forEach((b) => {
	add({ id: `hat-closed-${b + 1}`, name: `Closed hi-hat ${b + 1}`, category: "drums", keywords: ["hi-hat", "hat", "drum", "tick"], render: () => done(st(hat(false, b, 410 + b))) });
	add({ id: `hat-open-${b + 1}`, name: `Open hi-hat ${b + 1}`, category: "drums", keywords: ["hi-hat", "open", "cymbal", "drum"], render: () => done(st(hat(true, b, 420 + b))) });
});
[1, 1.6, 2.4].forEach((s, i) => add({ id: `clap-${i + 1}`, name: `Clap ${i + 1}`, category: "drums", keywords: ["clap", "hand clap", "drum"], render: () => done(st(clap(s, 430 + i))) }));
[90, 120, 160, 210].forEach((p, i) => add({ id: `tom-${i + 1}`, name: `Tom ${i + 1}`, category: "drums", keywords: ["tom", "drum", "fill"], render: () => done(st(tom(p))) }));
add({
	id: "crash",
	name: "Crash cymbal",
	category: "drums",
	keywords: ["crash", "cymbal", "drum"],
	render: () => {
		const o = buffer(3);
		noise(o, { seconds: 3, gain: (t) => (t < 0.003 ? t / 0.003 : Math.exp(-t * 4)), seed: 440 });
		filter(o, "highpass", 4000);
		filter(o, "peaking", 7000, 0.8, 6);
		return done(st(room(o, 0.2)));
	},
});
add({
	id: "shaker",
	name: "Shaker",
	category: "drums",
	keywords: ["shaker", "percussion"],
	render: () => {
		const o = buffer(0.25);
		noise(o, { seconds: 0.25, gain: env.swell, seed: 441 });
		filter(o, "highpass", 5000);
		return done(st(o));
	},
});
add({ id: "cowbell", name: "Cowbell", category: "drums", keywords: ["cowbell", "percussion"], render: () => {
	const o = buffer(0.6);
	for (const f of [540, 800]) tone(o, { seconds: 0.6, freq: f, gain: env.decay(9), wave: "square" });
	filter(o, "lowpass", 4000);
	return done(st(o));
} });
add({ id: "rim", name: "Rim click", category: "drums", keywords: ["rim", "rimshot", "click", "drum"], render: () => {
	const o = buffer(0.15);
	tone(o, { seconds: 0.15, freq: 1700, gain: env.decay(40) });
	noise(o, { seconds: 0.03, gain: (t) => 0.4 * (1 - t), seed: 442 });
	return done(st(o));
} });
// Short beats.
for (const bpm of [80, 95, 110, 128]) {
	for (const style of ["basic", "four-floor"] as const) {
		add({
			id: `beat-${bpm}-${style}`,
			name: `${style === "basic" ? "Beat" : "Dance beat"} ${bpm} BPM`,
			category: "drums",
			keywords: ["beat", "drum loop", "rhythm", String(bpm)],
			render: () => {
				const step = 60 / bpm / 2;
				const o = buffer(step * 16 + 0.5);
				for (let s = 0; s < 16; s++) {
					const at = s * step;
					if (style === "four-floor" ? s % 2 === 0 : s === 0 || s === 5 || s === 8 || s === 10) mix(o, kick(55, 1.2), at, 0.9);
					if (s % 4 === 2) mix(o, style === "basic" ? snare(200, 0.6, 450 + s) : clap(1.4, 450 + s), at, 0.7);
					mix(o, hat(style === "four-floor" && s % 2 === 1, 1, 460 + s), at, 0.25);
				}
				return done(st(o));
			},
		});
	}
}
add({ id: "drumroll", name: "Drum roll", category: "drums", keywords: ["drum roll", "suspense", "reveal"], render: () => {
	const o = buffer(2.6);
	for (let t = 0; t < 2.3; t += 0.045) mix(o, snare(210, 1.2, 470 + Math.round(t * 100)), t, 0.25 + 0.5 * (t / 2.3));
	mix(o, (() => {
		const c = buffer(1.2);
		noise(c, { seconds: 1.2, gain: (t) => Math.exp(-t * 4), seed: 480 });
		filter(c, "highpass", 4000);
		return c;
	})(), 2.3, 0.9);
	return done(st(o));
} });

// Musical stingers.
const CHORDS: Array<[string, number[]]> = [["major", [0, 4, 7, 12]], ["minor", [0, 3, 7, 12]], ["sus", [0, 5, 7, 12]], ["seventh", [0, 4, 7, 10]]];
for (const root of [60, 62, 65, 67]) {
	for (const [chordName, intervals] of CHORDS) {
		for (const kind of ["piano", "pluck"] as const) {
			add({
				id: `chord-${kind}-${root}-${chordName}`,
				name: `${kind === "piano" ? "Piano" : "Pluck"} chord ${NOTE_NAMES[root % 12]} ${chordName}`,
				category: "musical",
				keywords: ["chord", "stinger", "music", kind, chordName],
				render: () => {
					const o = buffer(2.2);
					for (const iv of intervals) mix(o, note(NOTE(root + iv), 2.2, kind, 0.4));
					return done(st(room(o, 0.25)));
				},
			});
		}
	}
}
const ARPS: Array<[string, number[]]> = [["up", [0, 4, 7, 12, 16]], ["down", [16, 12, 7, 4, 0]], ["minor up", [0, 3, 7, 12, 15]], ["sparkle", [12, 19, 24, 28, 31]]];
for (const [name, steps] of ARPS) {
	for (const kind of ["bell", "marimba", "glass"] as const) {
		add({
			id: `arp-${name.replace(" ", "-")}-${kind}`,
			name: `${kind[0].toUpperCase()}${kind.slice(1)} arpeggio ${name}`,
			category: "musical",
			keywords: ["arpeggio", "chime", "magic", "music", kind],
			render: () => {
				const o = buffer(steps.length * 0.09 + 1.4);
				steps.forEach((s, i) => mix(o, note(NOTE(72 + s), 1.4, kind, 0.5), i * 0.09));
				return done(st(room(o, 0.3)));
			},
		});
	}
}
for (const [name, seq] of [["Ta-da", [[60, 0], [64, 0.12], [67, 0.24], [72, 0.36]]], ["Victory", [[67, 0], [67, 0.12], [67, 0.24], [72, 0.4]]], ["Level complete", [[72, 0], [76, 0.1], [79, 0.2], [84, 0.3]]]] as const) {
	add({
		id: `fanfare-${name.toLowerCase().replace(/\W+/g, "-")}`,
		name: name === "Ta-da" ? "Ta-da fanfare" : name,
		category: "musical",
		keywords: ["fanfare", "win", "success", "ta-da"],
		render: () => {
			const o = buffer(1.8);
			for (const [n, at] of seq) {
				const v = buffer(1.3);
				tone(v, { seconds: 1.3, freq: NOTE(n), gain: env.attackDecay(0.02, 3), wave: "saw" });
				filter(v, "lowpass", 3000);
				mix(o, v, at, 0.35);
			}
			return done(st(room(o, 0.3)));
		},
	});
}
for (const [name, dir] of [["Harp up", 1], ["Harp down", -1]] as const) {
	add({ id: `harp-${dir > 0 ? "up" : "down"}`, name, category: "musical", keywords: ["harp", "glissando", "dream", "magic"], render: () => {
		const scale = [0, 2, 4, 7, 9];
		const o = buffer(2.2);
		for (let i = 0; i < 14; i++) {
			const k = dir > 0 ? i : 13 - i;
			mix(o, note(NOTE(60 + Math.floor(k / 5) * 12 + scale[k % 5]), 1.2, "pluck", 0.35), i * 0.055);
		}
		return done(st(room(o, 0.35)));
	} });
}
for (const n of [60, 64, 67, 72]) {
	add({ id: `pad-${n}`, name: `Soft pad ${NOTE_NAMES[n % 12]}${n === 72 ? " high" : ""}`, category: "musical", keywords: ["pad", "ambient", "background", "dream"], render: () => {
		const o = buffer(3.5);
		for (const iv of [0, 7, 12, 16]) mix(o, note(NOTE(n + iv - 12), 3.5, "pad", 0.3));
		return done(st(room(o, 0.4, 1.5)));
	} });
}
add({ id: "sad-trombone-2", name: "Sad horn 2", category: "funny", keywords: ["sad", "fail", "wah wah", "trombone"], render: () => {
	const o = buffer(2.2);
	[[67, 0], [66, 0.45], [65, 0.9], [64, 1.35]].forEach(([n, at], i) => {
		const v = buffer(i === 3 ? 0.85 : 0.45);
		tone(v, { seconds: v.length / SFX_RATE, freq: (t) => NOTE(n) * (1 + (i === 3 ? 0.02 * Math.sin(t * 40) : 0)), gain: env.fadeOut(0.6), wave: "saw" });
		filter(v, "lowpass", 1400);
		mix(o, v, at, 0.4);
	});
	return done(st(o));
} });

// Sci-fi and tech.
for (let i = 0; i < 6; i++) {
	add({ id: `laser-${i + 1}`, name: `Laser ${i + 1}`, category: "scifi", keywords: ["laser", "shoot", "pew", "sci-fi"], render: () => {
		const s = 0.18 + i * 0.05;
		const o = buffer(s);
		tone(o, { seconds: s, freq: (t) => (1800 + i * 300) * Math.exp(-t * (3 + i * 0.6)) + 200, gain: env.decay(4), wave: i % 2 ? "square" : "saw" });
		filter(o, "lowpass", 6000);
		return done(st(o));
	} });
}
for (let i = 0; i < 4; i++) {
	add({ id: `zap-${i + 1}`, name: `Zap ${i + 1}`, category: "scifi", keywords: ["zap", "electric", "shock", "spark"], render: () => {
		const o = buffer(0.35);
		const r = makeRandom(500 + i);
		tone(o, { seconds: 0.35, freq: () => 300 + r() * 2500 * (i + 1), gain: env.decay(7), wave: "square" });
		filter(o, "highpass", 600);
		return done(st(o));
	} });
}
for (const [name, up] of [["Power up", true], ["Power down", false], ["Charge up", true], ["Shut down", false]] as const) {
	add({ id: `power-${name.toLowerCase().replace(" ", "-")}`, name, category: "scifi", keywords: ["power", up ? "up" : "down", "energy", "charge"], render: () => {
		const s = name.startsWith("Charge") || name.startsWith("Shut") ? 1.6 : 0.8;
		const o = buffer(s);
		tone(o, { seconds: s, freq: (t) => (up ? 200 * 8 ** t : 1600 / 8 ** t) * (1 + 0.02 * Math.sin(t * 90)), gain: (t) => 0.5 * (up ? 0.4 + t * 0.6 : 1 - t * 0.7), wave: "saw" });
		filter(o, "lowpass", 5000);
		return done(st(room(o, 0.2)));
	} });
}
for (let i = 0; i < 6; i++) {
	add({ id: `robot-${i + 1}`, name: `Robot beeps ${i + 1}`, category: "scifi", keywords: ["robot", "beep", "computer", "droid"], render: () => {
		const r = makeRandom(520 + i);
		const o = buffer(0.9);
		for (let k = 0; k < 7; k++) tone(o, { start: k * 0.11, seconds: 0.09, freq: 600 + r() * 1800, gain: (t) => 0.4 * Math.sin(Math.PI * t), wave: k % 2 ? "square" : "sine" });
		filter(o, "lowpass", 6000);
		return done(st(o));
	} });
}
for (let i = 0; i < 8; i++) {
	add({ id: `glitch-${i + 1}`, name: `Glitch ${i + 1}`, category: "scifi", keywords: ["glitch", "digital", "error", "data", "transition"], render: () => {
		const r = makeRandom(540 + i);
		const s = 0.3 + (i % 4) * 0.12;
		const o = buffer(s);
		let at = 0;
		while (at < s - 0.02) {
			const len = 0.01 + r() * 0.05;
			if (r() < 0.5) noise(o, { start: at, seconds: len, gain: 0.6, seed: 541 + Math.round(at * 1000) });
			else tone(o, { start: at, seconds: len, freq: 100 + r() * 3000, gain: 0.5, wave: "square" });
			at += len + r() * 0.02;
		}
		return done(pan(o, (t) => Math.sin(t * 20 + i)));
	} });
}
for (const [name, f, speed] of [["Alarm", 880, 4], ["Siren", 600, 1.2], ["Red alert", 440, 2], ["Warning beeps", 1200, 8]] as const) {
	add({ id: `alarm-${name.toLowerCase().replace(" ", "-")}`, name, category: "scifi", keywords: ["alarm", "siren", "alert", "warning"], render: () => {
		const o = buffer(2.4);
		tone(o, { seconds: 2.4, freq: (t) => (name === "Warning beeps" ? f : f * (1 + 0.35 * Math.sin(2 * Math.PI * speed * t * 2.4))), gain: (t) => (name === "Warning beeps" ? (Math.floor(t * 2.4 * speed) % 2 ? 0 : 0.5) : 0.5) * env.fadeOut(0.85)(t), wave: name === "Siren" ? "triangle" : "square" });
		filter(o, "lowpass", 4500);
		return done(st(o));
	} });
}
for (let i = 0; i < 3; i++) {
	add({ id: `teleport-${i + 1}`, name: `Teleport ${i + 1}`, category: "scifi", keywords: ["teleport", "warp", "magic", "portal"], render: () => {
		const o = buffer(1.4);
		for (let k = 0; k < 5; k++) tone(o, { seconds: 1.4, freq: (t) => (300 + k * 170 + i * 90) * 3 ** t * (1 + 0.05 * Math.sin(t * 60 + k)), gain: (t) => 0.15 * Math.sin(Math.PI * t) });
		noise(o, { seconds: 1.4, gain: (t) => 0.15 * Math.sin(Math.PI * t), seed: 560 + i });
		filter(o, "lowpass", 8000);
		return done(pan(room(o, 0.35), (t) => Math.sin(t * 9)));
	} });
}
for (const [name, f] of [["Scanner", 1400], ["Radar ping", 1100], ["Sonar", 700]] as const) {
	add({ id: `scan-${name.toLowerCase().replace(" ", "-")}`, name, category: "scifi", keywords: ["scan", "radar", "ping", "sonar"], render: () => {
		const o = buffer(1.6);
		tone(o, { seconds: 1.6, freq: f, gain: (t) => (t < 0.005 ? t * 200 : Math.exp(-t * 4)) });
		return done(st(room(o, 0.45, 1.6)));
	} });
}

// Game.
for (let i = 0; i < 5; i++) {
	add({ id: `coin-${i + 1}`, name: `Coin ${i + 1}`, category: "game", keywords: ["coin", "collect", "pickup", "money"], render: () => {
		const o = buffer(0.45);
		const base = 900 + i * 150;
		tone(o, { seconds: 0.07, freq: base, gain: 0.5, wave: "square" });
		tone(o, { start: 0.07, seconds: 0.35, freq: base * 1.335, gain: env.decay(6), wave: "square" });
		filter(o, "lowpass", 7000);
		return done(st(o));
	} });
	add({ id: `jump-${i + 1}`, name: `Jump ${i + 1}`, category: "game", keywords: ["jump", "boing", "hop"], render: () => {
		const o = buffer(0.3);
		tone(o, { seconds: 0.3, freq: (t) => (180 + i * 40) * (1 + 2.5 * t), gain: env.decay(4), wave: "square" });
		filter(o, "lowpass", 5000);
		return done(st(o));
	} });
}
for (let i = 0; i < 4; i++) {
	add({ id: `hurt-${i + 1}`, name: `Hurt ${i + 1}`, category: "game", keywords: ["hurt", "damage", "hit", "ouch"], render: () => {
		const o = buffer(0.35);
		tone(o, { seconds: 0.35, freq: (t) => (500 - i * 60) * (1 - 0.6 * t) * (1 + 0.1 * Math.sin(t * 120)), gain: env.decay(5), wave: "square" });
		filter(o, "lowpass", 4000);
		return done(st(o));
	} });
	add({ id: `explosion-8bit-${i + 1}`, name: `8-bit explosion ${i + 1}`, category: "game", keywords: ["explosion", "8-bit", "retro", "boom"], render: () => {
		const o = buffer(1 + i * 0.3);
		noise(o, { seconds: 1 + i * 0.3, gain: env.decay(3 + i), seed: 600 + i });
		// Crush: hold each sample for a while for a chunky retro sound.
		const hold = 6 + i * 4;
		for (let k = 0; k < o.length; k++) o[k] = o[k - (k % hold)];
		filter(o, "lowpass", 3000 - i * 400);
		return done(st(o));
	} });
}
for (const [name, seq] of [["Extra life", [76, 79, 88, 84, 86, 91]], ["Select", [84, 91]], ["Menu move", [79]], ["Game start", [60, 64, 67, 72, 67, 72]], ["Game over", [67, 63, 60, 55]], ["Secret found", [79, 78, 75, 69, 68, 76, 80, 84]]] as const) {
	add({ id: `chip-${name.toLowerCase().replace(/\s+/g, "-")}`, name, category: "game", keywords: ["chiptune", "8-bit", "retro", name.toLowerCase()], render: () => {
		const step = name === "Game over" ? 0.22 : 0.08;
		const o = buffer(seq.length * step + 0.25);
		seq.forEach((n, k) => tone(o, { start: k * step, seconds: step * (k === seq.length - 1 ? 2.5 : 0.95), freq: NOTE(n), gain: 0.4, wave: "square" }));
		filter(o, "lowpass", 6000);
		return done(st(o));
	} });
}

// UI.
for (let i = 0; i < 8; i++) {
	add({ id: `pop-${i + 1}`, name: `Pop ${i + 1}`, category: "ui", keywords: ["pop", "bubble", "click", "appear"], render: () => {
		const o = buffer(0.12);
		tone(o, { seconds: 0.12, freq: (t) => (300 + i * 120) * (1 + 3 * Math.exp(-t * 25)), gain: env.decay(18) });
		return done(st(o));
	} });
}
for (let i = 0; i < 6; i++) {
	add({ id: `click-${i + 1}`, name: `Click ${i + 1}`, category: "ui", keywords: ["click", "tap", "button", "mouse"], render: () => {
		const o = buffer(0.06);
		noise(o, { seconds: 0.012, gain: (t) => 1 - t, seed: 700 + i });
		tone(o, { seconds: 0.05, freq: 2000 + i * 600, gain: env.decay(40) });
		filter(o, i % 2 ? "highpass" : "peaking", 2500 + i * 500, 1, 6);
		return done(st(o));
	} });
}
for (let i = 0; i < 8; i++) {
	add({ id: `blip-${i + 1}`, name: `Blip ${i + 1}`, category: "ui", keywords: ["blip", "beep", "select", "ui"], render: () => {
		const o = buffer(0.14);
		tone(o, { seconds: 0.14, freq: NOTE(72 + i * 2), gain: env.attackDecay(0.05, 12), wave: (["sine", "triangle"] as Wave[])[i % 2] });
		return done(st(o));
	} });
}
const MELODIES: number[][] = [
	[72, 76], [76, 72], [72, 79], [79, 84], [72, 76, 79], [79, 76, 72], [67, 72, 76, 79], [84, 79, 76, 72],
	[72, 74, 76], [76, 81], [74, 78, 81], [69, 73, 76, 81], [81, 76], [77, 81, 84], [72, 72, 79], [76, 79, 83],
];
MELODIES.forEach((seq, i) => {
	for (const kind of ["bell", "marimba"] as const) {
		add({ id: `notify-${i + 1}-${kind}`, name: `Notification ${i + 1} (${kind})`, category: "ui", keywords: ["notification", "alert", "message", "ding", kind], render: () => {
			const o = buffer(seq.length * 0.12 + 0.9);
			seq.forEach((n, k) => mix(o, note(NOTE(n), 0.9, kind, 0.5), k * 0.12));
			return done(st(room(o, 0.2)));
		} });
	}
});
for (const [name, ok] of [["Correct", true], ["Success", true], ["Done", true], ["Wrong", false], ["Error", false], ["Denied", false]] as const) {
	add({ id: `answer-${name.toLowerCase()}`, name: name === "Success" ? "Right answer" : name === "Wrong" ? "Wrong answer" : name, category: "ui", keywords: [ok ? "correct" : "wrong", ok ? "success" : "error", "answer", "quiz"], render: () => {
		const o = buffer(0.7);
		if (ok) {
			const seq = name === "Correct" ? [76, 84] : name === "Success" ? [72, 76, 79, 84] : [79, 84];
			seq.forEach((n, k) => mix(o, note(NOTE(n), 0.5, "bell", 0.5), k * 0.08));
		} else {
			tone(o, { seconds: name === "Denied" ? 0.25 : 0.5, freq: name === "Wrong" ? 150 : 110, gain: 0.5, wave: "saw" });
			if (name === "Denied") tone(o, { start: 0.3, seconds: 0.25, freq: 110, gain: 0.5, wave: "saw" });
			filter(o, "lowpass", 1800);
		}
		return done(st(o));
	} });
}
for (const [name, up] of [["Toggle on", true], ["Toggle off", false], ["Swipe up", true], ["Swipe down", false]] as const) {
	add({ id: `ui-${name.toLowerCase().replace(" ", "-")}`, name, category: "ui", keywords: ["toggle", "switch", "swipe", "ui"], render: () => {
		const s = name.startsWith("Swipe") ? 0.25 : 0.1;
		const o = buffer(s);
		if (name.startsWith("Swipe")) {
			noise(o, { seconds: s, gain: env.swell, seed: 720 });
			sweepFilter(o, "lowpass", (t) => (up ? 800 * 10 ** t : 8000 / 10 ** t), 2);
		} else tone(o, { seconds: s, freq: (t) => (up ? 600 + 600 * t : 1200 - 600 * t), gain: env.decay(10) });
		return done(st(o));
	} });
}
for (let i = 0; i < 4; i++) {
	add({ id: `typing-${i + 1}`, name: `Typing ${i + 1}`, category: "everyday", keywords: ["typing", "keyboard", "type", "computer"], render: () => {
		const r = makeRandom(740 + i);
		const o = buffer(2);
		for (let t = 0.02; t < 1.9; t += 0.06 + r() * (0.12 + i * 0.03)) {
			const k = buffer(0.04);
			noise(k, { seconds: 0.02, gain: (x) => 1 - x, seed: 741 + Math.round(t * 997) });
			tone(k, { seconds: 0.03, freq: 1800 + r() * 1500, gain: env.decay(50) });
			mix(o, k, t, 0.4 + r() * 0.4);
		}
		filter(o, "highpass", 900);
		return done(st(o));
	} });
}

// Everyday.
for (let i = 0; i < 3; i++) {
	add({ id: `shutter-${i + 1}`, name: `Camera shutter ${i + 1}`, category: "everyday", keywords: ["camera", "shutter", "photo", "snap"], render: () => {
		const o = buffer(0.3);
		for (const at of [0, 0.08 + i * 0.03]) {
			const c = buffer(0.08);
			noise(c, { seconds: 0.06, gain: (t) => Math.exp(-t * 18), seed: 760 + i });
			filter(c, "peaking", 3500, 1.5, 8);
			mix(o, c, at);
		}
		return done(st(o));
	} });
}
for (let i = 0; i < 3; i++) {
	add({ id: `knock-${i + 1}`, name: `Door knock ${i + 1}`, category: "everyday", keywords: ["knock", "door", "visitor"], render: () => {
		const o = buffer(1.2);
		for (let k = 0; k < 3; k++) mix(o, note(180 + i * 30, 0.3, "marimba", 0.9), k * (0.2 + i * 0.04));
		filter(o, "lowpass", 1500);
		return done(st(room(o, 0.15)));
	} });
}
for (let i = 0; i < 2; i++) {
	add({ id: `tick-${i + 1}`, name: `Clock ticking ${i + 1}`, category: "everyday", keywords: ["clock", "tick", "tock", "time", "timer"], render: () => {
		const o = buffer(4);
		for (let k = 0; k < 4; k++) mix(o, note(k % 2 ? 1800 + i * 300 : 1500 + i * 300, 0.1, "marimba", 0.8), k + 0.02);
		return done(st(o));
	} });
}
for (let i = 0; i < 3; i++) {
	add({ id: `countdown-${i + 1}`, name: `Countdown beeps ${i + 1}`, category: "everyday", keywords: ["countdown", "beep", "start", "timer", "3 2 1"], render: () => {
		const o = buffer(3.9);
		for (let k = 0; k < 4; k++) tone(o, { start: k, seconds: k === 3 ? 0.8 : 0.18, freq: (k === 3 ? 1760 : 880) * (1 + i * 0.12), gain: k === 3 ? env.fadeOut(0.5) : 0.5, wave: i === 2 ? "square" : "sine" });
		filter(o, "lowpass", 6000);
		return done(st(o));
	} });
}
for (let i = 0; i < 4; i++) {
	add({ id: `ringtone-${i + 1}`, name: `Phone ring ${i + 1}`, category: "everyday", keywords: ["phone", "ring", "ringtone", "call"], render: () => {
		const o = buffer(3);
		const seqs = [[76, 79, 76, 79], [72, 76, 79, 76], [84, 84, 79, 79], [69, 73, 76, 81]];
		for (let rep = 0; rep < 2; rep++) seqs[i].forEach((n, k) => mix(o, note(NOTE(n), 0.3, "marimba", 0.6), rep * 1.4 + k * 0.15));
		return done(st(o));
	} });
}
add({ id: "vibrate", name: "Phone vibrate", category: "everyday", keywords: ["vibrate", "phone", "buzz"], render: () => {
	const o = buffer(1.5);
	for (const at of [0, 0.75]) tone(o, { start: at, seconds: 0.5, freq: 160, gain: (t) => 0.6 * Math.sin(Math.PI * t), wave: "square" });
	filter(o, "lowpass", 400);
	return done(st(o));
} });
for (let i = 0; i < 4; i++) {
	add({ id: `steps-${i + 1}`, name: `Footsteps ${i + 1}`, category: "everyday", keywords: ["footsteps", "walk", "steps"], render: () => {
		const o = buffer(3);
		const gap = [0.55, 0.45, 0.35, 0.25][i];
		for (let t = 0.05; t < 2.8; t += gap) {
			const s = buffer(0.15);
			noise(s, { seconds: 0.12, gain: (x) => Math.exp(-x * 8), seed: 800 + Math.round(t * 100) });
			filter(s, "lowpass", 900 + i * 200);
			mix(o, s, t, 0.8);
		}
		return done(st(o));
	} });
}
add({ id: "pen-click", name: "Pen click", category: "everyday", keywords: ["pen", "click"], render: () => {
	const o = buffer(0.12);
	noise(o, { seconds: 0.01, gain: 1, seed: 820 });
	tone(o, { seconds: 0.05, freq: 3200, gain: env.decay(60) });
	return done(st(o));
} });
add({ id: "zipper", name: "Zipper", category: "everyday", keywords: ["zip", "zipper", "bag"], render: () => {
	const o = buffer(0.8);
	const r = makeRandom(821);
	for (let t = 0; t < 0.75; t += 0.006) noise(o, { start: t, seconds: 0.003, gain: 0.4 + r() * 0.4, seed: 822 + Math.round(t * 1e4) });
	filter(o, "highpass", 1500);
	return done(st(o));
} });
add({ id: "paper", name: "Paper rustle", category: "everyday", keywords: ["paper", "page", "rustle", "flip"], render: () => {
	const o = buffer(0.9);
	noise(o, { seconds: 0.9, gain: (t) => 0.6 * Math.abs(Math.sin(t * 9)) * Math.sin(Math.PI * t), seed: 830 });
	filter(o, "highpass", 2000);
	return done(st(o));
} });
add({ id: "heartbeat-slow", name: "Slow heartbeat", category: "everyday", keywords: ["heart", "beat", "pulse", "tension"], render: () => {
	const o = buffer(3.2);
	for (let b = 0; b < 3; b++) {
		mix(o, kick(48, 0.6, 0.3), b * 1, 0.9);
		mix(o, kick(42, 0.6, 0.3), b * 1 + 0.22, 0.6);
	}
	filter(o, "lowpass", 180);
	return done(st(o));
} });

// Nature and weather (short loops, under five seconds).
for (const [name, density, seed] of [["Light rain", 60, 900], ["Rain", 200, 901], ["Heavy rain", 600, 902]] as const) {
	add({ id: `rain-${seed}`, name, category: "nature", keywords: ["rain", "weather", "storm", "ambient"], render: () => {
		const o = buffer(4.5);
		noise(o, { seconds: 4.5, gain: (t) => 0.15 * env.swell(Math.min(1, t * 6)) * (t > 0.85 ? (1 - t) / 0.15 : 1), seed });
		filter(o, "lowpass", 6000);
		const r = makeRandom(seed);
		for (let k = 0; k < density; k++) {
			const at = r() * 4.3;
			const drop = buffer(0.02);
			noise(drop, { seconds: 0.01, gain: (x) => 1 - x, seed: seed + k });
			mix(o, drop, at, 0.15 + r() * 0.25);
		}
		filter(o, "highpass", 300);
		return done(pan(o, (t) => 0.2 * Math.sin(t * 7)));
	} });
}
for (const [name, cut, seed] of [["Soft wind", 700, 910], ["Wind", 1200, 911], ["Storm wind", 2200, 912]] as const) {
	add({ id: `wind-${seed}`, name, category: "nature", keywords: ["wind", "air", "weather", "ambient"], render: () => {
		const o = buffer(4.5);
		noise(o, { seconds: 4.5, gain: env.swell, seed });
		sweepFilter(o, "lowpass", (t) => cut * (0.6 + 0.4 * Math.sin(t * 11) ** 2), 4);
		return done(pan(o, (t) => 0.5 * Math.sin(t * 5)));
	} });
}
for (let i = 0; i < 3; i++) {
	add({ id: `thunder-${i + 1}`, name: `Thunder ${i + 1}`, category: "nature", keywords: ["thunder", "storm", "lightning", "weather"], render: () => {
		const o = buffer(4.2);
		noise(o, { seconds: 4.2, gain: (t) => (t < 0.02 + i * 0.05 ? t / (0.02 + i * 0.05) : Math.exp(-(t - 0.05) * (2 + i))) * (0.7 + 0.3 * Math.sin(t * 40)), seed: 920 + i });
		filter(o, "lowpass", 500 + i * 300);
		return done(st(room(o, 0.4, 1.8)));
	} });
}
for (let i = 0; i < 2; i++) {
	add({ id: `waves-${i + 1}`, name: `Ocean waves ${i + 1}`, category: "nature", keywords: ["ocean", "sea", "waves", "beach"], render: () => {
		const o = buffer(4.8);
		noise(o, { seconds: 4.8, gain: (t) => 0.5 * Math.sin(Math.PI * t) ** (2 + i), seed: 930 + i });
		sweepFilter(o, "lowpass", (t) => 300 + 2500 * Math.sin(Math.PI * t) ** 3, 1);
		return done(pan(o, (t) => -0.6 + 1.2 * t));
	} });
}
add({ id: "stream", name: "Stream", category: "nature", keywords: ["water", "stream", "river", "brook"], render: () => {
	const o = buffer(4.5);
	const r = makeRandom(940);
	for (let k = 0; k < 140; k++) tone(o, { start: r() * 4.3, seconds: 0.05, freq: (t) => 600 + r() * 1500 + 800 * t, gain: (t) => 0.2 * Math.sin(Math.PI * t) });
	noise(o, { seconds: 4.5, gain: (t) => 0.06 * Math.sin(Math.PI * t), seed: 941 });
	filter(o, "highpass", 300);
	return done(pan(o, (t) => 0.3 * Math.sin(t * 13)));
} });
add({ id: "fire", name: "Campfire", category: "nature", keywords: ["fire", "crackle", "campfire", "fireplace"], render: () => {
	const o = buffer(4.5);
	noise(o, { seconds: 4.5, gain: (t) => 0.08 * Math.sin(Math.PI * t), seed: 950 });
	filter(o, "lowpass", 700);
	const r = makeRandom(951);
	for (let k = 0; k < 90; k++) {
		const c = buffer(0.01);
		noise(c, { seconds: 0.006, gain: 1, seed: 952 + k });
		mix(o, c, 0.1 + r() * 4.2, 0.2 + r() * 0.6);
	}
	return done(st(o));
} });
for (let i = 0; i < 4; i++) {
	add({ id: `bird-${i + 1}`, name: `Bird chirps ${i + 1}`, category: "nature", keywords: ["bird", "chirp", "tweet", "morning", "nature"], render: () => {
		const r = makeRandom(960 + i);
		const o = buffer(2.5);
		for (let k = 0; k < 6 + i * 2; k++) {
			const at = r() * 2.2;
			const base = 2500 + r() * 2500;
			tone(o, { start: at, seconds: 0.08 + r() * 0.08, freq: (t) => base * (1 + (i % 2 ? 0.4 : -0.3) * t + 0.08 * Math.sin(t * 60)), gain: (t) => 0.3 * Math.sin(Math.PI * t) });
		}
		return done(pan(room(o, 0.2), (t) => 0.6 * Math.sin(t * 3 + i)));
	} });
}
add({ id: "crickets", name: "Crickets", category: "nature", keywords: ["crickets", "night", "summer", "insects"], render: () => {
	const o = buffer(4.5);
	for (let k = 0; k < 18; k++) {
		const at = 0.1 + k * 0.24;
		tone(o, { start: at, seconds: 0.12, freq: 4300, gain: (t) => 0.25 * Math.abs(Math.sin(t * 40)) });
	}
	return done(pan(o, () => 0.2));
} });

export const MORE_SFX: MoreSfx[] = out;
