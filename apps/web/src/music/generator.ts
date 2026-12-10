// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Original background music, composed and synthesised on the fly. Each mood
 * has its own tempo, chords, drums and instruments; a seed picks variations,
 * so every press of "Shuffle" gives a different piece. No samples, no AI:
 * oscillators, noise, plucked-string synthesis and simple rules.
 */
import { designBiquad, runBiquad } from "@/audio-effects/smart-audio";

export const MUSIC_RATE = 44100;

/** The five arrangements the generator knows; every mood uses one of them. */
type Engine = "lofi" | "upbeat" | "epic" | "calm" | "arabic";

export type MusicMood =
	| Engine
	| "hiphop" | "jazzy" | "nostalgic" | "sad" | "romantic" | "dreamy" | "dance" | "corporate"
	| "kids" | "summer" | "action" | "suspense" | "heroic" | "kurd" | "oriental"
	| "trap" | "latin" | "funk" | "house" | "chillhop" | "study" | "meditation" | "lullaby" | "hopeful" | "elegant"
	| "documentary" | "adventure" | "horror" | "sport" | "bayati" | "rast" | "nahawand" | "saba" | "ramadan" | "tech"
	| "retrowave" | "acoustic";

interface MoodInfo {
	id: MusicMood;
	name: string;
	hint: string;
	bpm: number;
	engine: Engine;
	progressions?: number[][][];
	scale?: number[];
}

const MINOR_PROGRESSIONS = [
	[[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]],
	[[57, 60, 64], [50, 53, 57], [53, 57, 60], [52, 56, 59]],
];
const MINOR_SCALE = [57, 59, 60, 62, 64, 65, 67, 69, 72];
const SUS_PROGRESSIONS = [[[48, 53, 55, 60], [50, 55, 57, 62], [53, 58, 60, 65], [55, 60, 62, 67]]];
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79];
const SEVENTH_PROGRESSIONS = [[[48, 52, 55, 59], [57, 60, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65]]];

export const MUSIC_MOODS: MoodInfo[] = [
	{ id: "lofi", name: "Lo-fi chill", hint: "Relaxed beats for vlogs and study videos", bpm: 80, engine: "lofi" },
	{ id: "upbeat", name: "Upbeat pop", hint: "Happy, energetic, for reels and ads", bpm: 118, engine: "upbeat" },
	{ id: "epic", name: "Epic cinematic", hint: "Big drums and strings for trailers", bpm: 90, engine: "epic" },
	{ id: "calm", name: "Calm piano", hint: "Soft piano and pads, no drums", bpm: 70, engine: "calm" },
	{ id: "arabic", name: "Arabic groove", hint: "Hijaz melody over a maqsoum rhythm", bpm: 100, engine: "arabic" },
	{ id: "hiphop", name: "Hip-hop beat", hint: "Head-nodding minor beat", bpm: 92, engine: "lofi", progressions: MINOR_PROGRESSIONS, scale: MINOR_SCALE },
	{ id: "jazzy", name: "Jazzy café", hint: "Slow, warm seventh chords", bpm: 72, engine: "lofi" },
	{ id: "nostalgic", name: "Nostalgic", hint: "Dusty, slow and wistful", bpm: 66, engine: "lofi", progressions: MINOR_PROGRESSIONS },
	{ id: "sad", name: "Sad piano", hint: "Minor piano for emotional moments", bpm: 60, engine: "calm", progressions: MINOR_PROGRESSIONS, scale: MINOR_SCALE },
	{ id: "romantic", name: "Romantic", hint: "Gentle piano for weddings and love stories", bpm: 66, engine: "calm" },
	{ id: "dreamy", name: "Dreamy", hint: "Floating suspended chords", bpm: 76, engine: "calm", progressions: SUS_PROGRESSIONS },
	{ id: "dance", name: "Dance", hint: "Four-on-the-floor party energy", bpm: 126, engine: "upbeat" },
	{ id: "corporate", name: "Corporate", hint: "Bright and positive for business videos", bpm: 106, engine: "upbeat", scale: PENTATONIC },
	{ id: "kids", name: "Kids & fun", hint: "Playful and bouncy", bpm: 132, engine: "upbeat", scale: PENTATONIC },
	{ id: "summer", name: "Summer", hint: "Sunny pop for travel and beach videos", bpm: 112, engine: "upbeat", progressions: [[[53, 57, 60], [48, 52, 55], [50, 53, 57], [55, 59, 62]]] },
	{ id: "action", name: "Action", hint: "Fast drums and strings for chases", bpm: 122, engine: "epic" },
	{ id: "suspense", name: "Suspense", hint: "Dark and slow, builds tension", bpm: 68, engine: "epic", progressions: [[[50, 53, 57], [49, 53, 56], [50, 53, 57], [46, 49, 53]]] },
	{ id: "heroic", name: "Heroic", hint: "Major-key triumph", bpm: 96, engine: "epic", progressions: [[[48, 52, 55], [53, 57, 60], [55, 59, 62], [48, 52, 55]]], scale: [60, 62, 64, 65, 67, 69, 71, 72] },
	{ id: "kurd", name: "Maqam Kurd", hint: "Melancholic Arabic melody", bpm: 92, engine: "arabic", progressions: [[[50, 53, 57], [48, 51, 55], [46, 50, 53], [50, 53, 57]]], scale: [62, 63, 65, 67, 69, 70, 72, 74, 75] },
	{ id: "oriental", name: "Oriental dance", hint: "Fast darbuka for celebrations", bpm: 118, engine: "arabic" },
	{ id: "trap", name: "Trap", hint: "Dark minor beat with a fast pulse", bpm: 140, engine: "lofi", progressions: MINOR_PROGRESSIONS, scale: MINOR_SCALE },
	{ id: "latin", name: "Latin pop", hint: "Warm minor groove for dancing", bpm: 96, engine: "upbeat", progressions: MINOR_PROGRESSIONS, scale: MINOR_SCALE },
	{ id: "funk", name: "Funk", hint: "Bouncy seventh chords", bpm: 108, engine: "upbeat", progressions: SEVENTH_PROGRESSIONS },
	{ id: "house", name: "Deep house", hint: "Steady club beat in minor", bpm: 124, engine: "upbeat", progressions: MINOR_PROGRESSIONS },
	{ id: "chillhop", name: "Chillhop", hint: "Floating chords over a soft beat", bpm: 86, engine: "lofi", progressions: SUS_PROGRESSIONS },
	{ id: "study", name: "Study beats", hint: "Simple and calm, keeps you focused", bpm: 74, engine: "lofi", scale: PENTATONIC },
	{ id: "meditation", name: "Meditation", hint: "Very slow floating pads", bpm: 54, engine: "calm", progressions: SUS_PROGRESSIONS, scale: PENTATONIC },
	{ id: "lullaby", name: "Lullaby", hint: "Gentle and sleepy for babies and night scenes", bpm: 62, engine: "calm", scale: PENTATONIC },
	{ id: "hopeful", name: "Hopeful piano", hint: "Rising major chords for inspiring stories", bpm: 78, engine: "calm", progressions: [[[48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60]]] },
	{ id: "elegant", name: "Elegant", hint: "Graceful and classy", bpm: 72, engine: "calm", progressions: SEVENTH_PROGRESSIONS },
	{ id: "documentary", name: "Documentary", hint: "Serious and thoughtful", bpm: 80, engine: "epic", progressions: MINOR_PROGRESSIONS, scale: MINOR_SCALE },
	{ id: "adventure", name: "Adventure", hint: "Bold major themes for journeys", bpm: 108, engine: "epic", progressions: [[[50, 54, 57], [55, 59, 62], [52, 55, 59], [57, 61, 64]]], scale: [62, 64, 66, 67, 69, 71, 73, 74] },
	{ id: "horror", name: "Horror", hint: "Unsettling and dark", bpm: 60, engine: "epic", progressions: [[[48, 51, 54], [49, 52, 55], [48, 51, 54], [47, 50, 53]]], scale: [60, 61, 63, 64, 66, 67, 69, 70] },
	{ id: "sport", name: "Sports energy", hint: "Driving drums for highlights", bpm: 128, engine: "epic" },
	{ id: "bayati", name: "Maqam Bayati", hint: "Warm, familiar Arabic mode", bpm: 96, engine: "arabic", progressions: [[[50, 53, 57], [48, 52, 55], [46, 50, 53], [50, 53, 57]]], scale: [62, 63, 65, 67, 69, 70, 72, 74] },
	{ id: "rast", name: "Maqam Rast", hint: "Proud and bright Arabic mode", bpm: 100, engine: "arabic", progressions: [[[48, 52, 55], [53, 57, 60], [55, 58, 62], [48, 52, 55]]], scale: [60, 62, 64, 65, 67, 69, 70, 72] },
	{ id: "nahawand", name: "Maqam Nahawand", hint: "Romantic, minor Arabic mode", bpm: 88, engine: "arabic", progressions: MINOR_PROGRESSIONS, scale: [60, 62, 63, 65, 67, 68, 71, 72] },
	{ id: "saba", name: "Maqam Saba", hint: "Deeply sad Arabic mode", bpm: 80, engine: "arabic", progressions: [[[50, 53, 57], [46, 50, 53], [48, 51, 55], [50, 53, 57]]], scale: [62, 63, 65, 66, 69, 70, 72, 74] },
	{ id: "ramadan", name: "Ramadan nights", hint: "Slow, spiritual Arabic melody", bpm: 76, engine: "arabic" },
	{ id: "tech", name: "Tech & startup", hint: "Clean, modern and optimistic", bpm: 112, engine: "upbeat", scale: PENTATONIC, progressions: SUS_PROGRESSIONS },
	{ id: "retrowave", name: "Retrowave", hint: "80s synth mood in minor", bpm: 110, engine: "upbeat", progressions: MINOR_PROGRESSIONS, scale: MINOR_SCALE },
	{ id: "acoustic", name: "Acoustic folk", hint: "Light and friendly strumming feel", bpm: 100, engine: "lofi", scale: PENTATONIC },
];

// ------------------------------------------------------------------ helpers

function random(seed: number): () => number {
	let s = (seed >>> 0) || 1;
	return () => {
		s ^= s << 13;
		s ^= s >>> 17;
		s ^= s << 5;
		return (s >>> 0) / 4294967296;
	};
}

const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

interface Track {
	left: Float32Array;
	right: Float32Array;
}

function track(length: number): Track {
	return { left: new Float32Array(length), right: new Float32Array(length) };
}

/** Adds a mono signal into a stereo track with a pan of -1..1. */
function addAt(out: Track, start: number, data: Float32Array, gain: number, pan = 0) {
	const l = Math.cos(((pan + 1) * Math.PI) / 4) * gain;
	const r = Math.sin(((pan + 1) * Math.PI) / 4) * gain;
	const end = Math.min(out.left.length, start + data.length);
	for (let i = Math.max(0, start); i < end; i++) {
		const v = data[i - start];
		out.left[i] += v * l;
		out.right[i] += v * r;
	}
}

function seconds(n: number): number {
	return Math.max(1, Math.round(n * MUSIC_RATE));
}

// ------------------------------------------------------------------ instruments

function kick(punch = 1): Float32Array {
	const out = new Float32Array(seconds(0.45));
	let phase = 0;
	for (let i = 0; i < out.length; i++) {
		const t = i / MUSIC_RATE;
		const f = 45 + 90 * Math.exp(-t * 28);
		phase += f / MUSIC_RATE;
		out[i] = Math.sin(2 * Math.PI * phase) * Math.exp(-t * 7) * punch;
	}
	return out;
}

function snare(rand: () => number, clap = false): Float32Array {
	const out = new Float32Array(seconds(clap ? 0.3 : 0.25));
	for (let i = 0; i < out.length; i++) {
		const t = i / MUSIC_RATE;
		const n = rand() * 2 - 1;
		// A clap is a few quick bursts.
		const burst = clap ? (t < 0.03 ? 0.6 + 0.4 * Math.sin(t * 900) ** 2 : 1) : 1;
		out[i] = n * Math.exp(-t * (clap ? 14 : 18)) * burst + (clap ? 0 : Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30) * 0.5);
	}
	runBiquad(designBiquad("highpass", clap ? 900 : 600, 0, 0.7, MUSIC_RATE), out);
	return out;
}

function hat(rand: () => number, open = false): Float32Array {
	const out = new Float32Array(seconds(open ? 0.25 : 0.06));
	for (let i = 0; i < out.length; i++) {
		out[i] = (rand() * 2 - 1) * Math.exp((-i / MUSIC_RATE) * (open ? 14 : 60));
	}
	runBiquad(designBiquad("highpass", 7000, 0, 0.7, MUSIC_RATE), out);
	return out;
}

function tom(freq: number): Float32Array {
	const out = new Float32Array(seconds(0.9));
	let phase = 0;
	for (let i = 0; i < out.length; i++) {
		const t = i / MUSIC_RATE;
		phase += (freq * (1 + 0.6 * Math.exp(-t * 18))) / MUSIC_RATE;
		out[i] = Math.sin(2 * Math.PI * phase) * Math.exp(-t * 4.5);
	}
	return out;
}

/** Darbuka: "dum" (low, open) and "tak" (sharp rim). */
function darbuka(kind: "dum" | "tak", rand: () => number): Float32Array {
	const out = new Float32Array(seconds(kind === "dum" ? 0.35 : 0.12));
	let phase = 0;
	for (let i = 0; i < out.length; i++) {
		const t = i / MUSIC_RATE;
		if (kind === "dum") {
			phase += (95 + 40 * Math.exp(-t * 25)) / MUSIC_RATE;
			out[i] = Math.sin(2 * Math.PI * phase) * Math.exp(-t * 9);
		} else {
			out[i] = ((rand() * 2 - 1) * 0.7 + Math.sin(2 * Math.PI * 620 * t) * 0.5) * Math.exp(-t * 45);
		}
	}
	if (kind === "tak") runBiquad(designBiquad("highpass", 1500, 0, 0.8, MUSIC_RATE), out);
	return out;
}

/** Plucked string (Karplus–Strong): oud, guitar, harp-like. */
function pluck(freq: number, length: number, rand: () => number, damping = 0.996, brightness = 0.5): Float32Array {
	const out = new Float32Array(seconds(length));
	const period = Math.max(2, Math.round(MUSIC_RATE / freq));
	const line = new Float32Array(period);
	for (let i = 0; i < period; i++) line[i] = rand() * 2 - 1;
	let prev = 0;
	for (let i = 0; i < out.length; i++) {
		const idx = i % period;
		const v = line[idx];
		out[i] = v;
		const next = (v * brightness + prev * (1 - brightness)) * damping;
		prev = v;
		line[idx] = next;
	}
	const fade = Math.min(out.length, seconds(0.02));
	for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
	return out;
}

/** Electric-piano-like tone: a few harmonics with a bell-ish decay. */
function keys(freq: number, length: number, decay = 2.2): Float32Array {
	const out = new Float32Array(seconds(length));
	const partials = [
		[1, 1],
		[2, 0.35],
		[3, 0.12],
		[4.01, 0.06],
	];
	const attackLen = seconds(0.005);
	const releaseLen = seconds(0.05);
	for (const [mult, amp] of partials) {
		const w = (2 * Math.PI * freq * mult) / MUSIC_RATE;
		if (w >= Math.PI) continue;
		// Rotating phasor: one multiply-add per sample instead of sin/exp.
		const c = Math.cos(w);
		const sn = Math.sin(w);
		const fall = Math.exp(-(decay * mult * 0.6) / MUSIC_RATE);
		let re = 0;
		let im = amp;
		let env = 1;
		for (let i = 0; i < out.length; i++) {
			const nre = re * c - im * sn;
			im = re * sn + im * c;
			re = nre;
			out[i] += re * env;
			env *= fall;
		}
	}
	for (let i = 0; i < Math.min(attackLen, out.length); i++) out[i] *= i / attackLen;
	for (let i = 0; i < Math.min(releaseLen, out.length); i++) out[out.length - 1 - i] *= i / releaseLen;
	return out;
}

/** Soft pad: three detuned saws through a gentle low-pass, slow attack. */
function pad(freqs: number[], length: number, cutoff = 1800): Float32Array {
	const out = new Float32Array(seconds(length));
	const attack = seconds(Math.min(0.8, length / 3));
	const release = seconds(Math.min(0.8, length / 3));
	for (const f of freqs) {
		for (const detune of [-0.004, 0, 0.005]) {
			let phase = Math.random() * 0; // deterministic start
			const inc = (f * (1 + detune)) / MUSIC_RATE;
			for (let i = 0; i < out.length; i++) {
				phase += inc;
				out[i] += ((phase % 1) * 2 - 1) * 0.12;
			}
		}
	}
	runBiquad(designBiquad("lowpass", cutoff, 0, 0.6, MUSIC_RATE), out);
	for (let i = 0; i < out.length; i++) {
		const a = Math.min(1, i / attack);
		const r = Math.min(1, (out.length - i) / release);
		out[i] *= a * r;
	}
	return out;
}

function bassNote(freq: number, length: number, wave: "sine" | "saw" = "sine"): Float32Array {
	const out = new Float32Array(seconds(length));
	let phase = 0;
	for (let i = 0; i < out.length; i++) {
		phase += freq / MUSIC_RATE;
		const p = phase % 1;
		const v = wave === "sine" ? Math.sin(2 * Math.PI * p) + 0.25 * Math.sin(4 * Math.PI * p) : p * 2 - 1;
		const t = i / MUSIC_RATE;
		const env = Math.min(1, t / 0.01) * Math.min(1, (out.length - i) / seconds(0.04)) * (0.75 + 0.25 * Math.exp(-t * 6));
		out[i] = v * env;
	}
	if (wave === "saw") runBiquad(designBiquad("lowpass", 700, 0, 0.8, MUSIC_RATE), out);
	return out;
}

function lead(freq: number, length: number, wave: "triangle" | "square" = "triangle"): Float32Array {
	const out = new Float32Array(seconds(length));
	let phase = 0;
	for (let i = 0; i < out.length; i++) {
		const t = i / MUSIC_RATE;
		const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t / 0.25);
		phase += (freq * vib) / MUSIC_RATE;
		const p = phase % 1;
		const v = wave === "triangle" ? 1 - 4 * Math.abs(p - 0.5) : p < 0.5 ? 0.6 : -0.6;
		const env = Math.min(1, t / 0.015) * Math.min(1, (out.length - i) / seconds(0.06));
		out[i] = v * env;
	}
	if (wave === "square") runBiquad(designBiquad("lowpass", 3000, 0, 0.7, MUSIC_RATE), out);
	return out;
}

// ------------------------------------------------------------------ composition

/** Chords as MIDI notes (root first). */
const PROGRESSIONS: Record<Engine, number[][][]> = {
	lofi: [
		[[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]],
		[[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59], [57, 60, 64, 67]],
	],
	upbeat: [
		[[48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
		[[53, 57, 60], [48, 52, 55], [55, 59, 62], [57, 60, 64]],
	],
	epic: [
		[[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]],
		[[50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52]],
	],
	calm: [
		[[48, 52, 55, 59], [45, 48, 52, 55], [53, 57, 60, 64], [55, 59, 62, 65]],
		[[53, 57, 60, 64], [48, 52, 55, 59], [50, 53, 57, 60], [55, 59, 62, 65]],
	],
	arabic: [
		[[50, 54, 57], [50, 54, 57], [48, 51, 55], [50, 54, 57]],
		[[50, 54, 57], [46, 50, 53], [48, 51, 55], [50, 54, 57]],
	],
};

/** Scales for melodies (MIDI). Arabic uses D Hijaz: D Eb F# G A Bb C. */
const SCALES: Record<Engine, number[]> = {
	lofi: [57, 60, 62, 64, 67, 69, 72, 74, 76],
	upbeat: [60, 62, 64, 67, 69, 72, 74, 76],
	epic: [62, 64, 65, 67, 69, 70, 72, 74],
	calm: [60, 62, 64, 67, 69, 72, 74, 76, 79],
	arabic: [62, 63, 66, 67, 69, 70, 72, 74, 75],
};

export interface MusicOptions {
	mood: MusicMood;
	seconds: number;
	seed?: number;
}

/** Composes and renders a piece; returns [left, right] at MUSIC_RATE. */
export function generateMusic({ mood, seconds: length, seed = 1 }: MusicOptions): Float32Array[] {
	const info = MUSIC_MOODS.find((m) => m.id === mood) ?? MUSIC_MOODS[0];
	const engine = info.engine;
	const rand = random(seed * 7919 + mood.length * 104729);
	const totalSamples = seconds(Math.max(3, Math.min(600, length)));
	const beat = 60 / info.bpm;
	const bar = beat * 4;
	const bars = Math.ceil(totalSamples / MUSIC_RATE / bar) + 1;
	const progressions = info.progressions ?? PROGRESSIONS[engine];
	const progression = progressions[Math.floor(rand() * progressions.length)];
	const scale = info.scale ?? SCALES[engine];
	const transpose = engine === "arabic" ? 0 : Math.floor(rand() * 5) - 2;

	const drums = track(totalSamples);
	const harmony = track(totalSamples);
	const bass = track(totalSamples);
	const melody = track(totalSamples);
	const at = (t: number) => Math.round(t * MUSIC_RATE);
	const swing = engine === "lofi" ? 0.06 : 0;

	const k = kick(engine === "upbeat" ? 1 : 0.9);
	const s = snare(rand, engine === "upbeat");
	const h = hat(rand);
	const ho = hat(rand, true);
	const dum = darbuka("dum", rand);
	const tak = darbuka("tak", rand);

	// Melody motif: a few notes repeated with variation, so it sounds composed.
	const motif = Array.from({ length: 8 }, () => Math.floor(rand() * scale.length));

	for (let b = 0; b < bars; b++) {
		const t0 = b * bar;
		if (t0 * MUSIC_RATE >= totalSamples) break;
		const chord = progression[b % progression.length].map((n) => n + transpose);
		const intro = b < 2;
		const section = Math.floor(b / 8) % 2; // A / B sections

		// ----- drums
		if (engine === "lofi") {
			for (let i = 0; i < 4; i++) {
				const bt = t0 + i * beat;
				if (i === 0 || (i === 2 && rand() < 0.6)) addAt(drums, at(bt), k, 0.75);
				if (i === 1 || i === 3) addAt(drums, at(bt), s, intro ? 0 : 0.32);
				for (const off of [0, 0.5]) addAt(drums, at(bt + (off ? beat / 2 + swing : 0)), h, 0.12, 0.2);
			}
		} else if (engine === "upbeat") {
			for (let i = 0; i < 4; i++) {
				const bt = t0 + i * beat;
				addAt(drums, at(bt), k, 0.85);
				if (!intro && (i === 1 || i === 3)) addAt(drums, at(bt), s, 0.4);
				addAt(drums, at(bt + beat / 2), i === 3 && b % 4 === 3 ? ho : h, 0.16, 0.25);
			}
		} else if (engine === "epic") {
			if (!intro) {
				const hits = [0, 1.5, 2, 3, 3.5];
				for (const hpos of hits) addAt(drums, at(t0 + hpos * beat), tom(hpos % 1 ? 82 : 55), 0.55);
			}
			addAt(drums, at(t0), k, 0.9);
		} else if (engine === "arabic") {
			// Maqsoum: dum tak - tak dum - tak -
			const pattern: Array<[number, "dum" | "tak"]> = [
				[0, "dum"],
				[0.5, "tak"],
				[1.5, "tak"],
				[2, "dum"],
				[3, "tak"],
			];
			for (const [pos, kind] of pattern) {
				if (intro && kind === "tak") continue;
				addAt(drums, at(t0 + pos * beat), kind === "dum" ? dum : tak, kind === "dum" ? 0.8 : 0.45, kind === "tak" ? 0.15 : 0);
			}
		}

		// ----- harmony
		if (engine === "lofi" || engine === "calm") {
			const decay = engine === "calm" ? 1.2 : 2;
			if (engine === "calm") {
				// Arpeggios.
				for (let i = 0; i < 8; i++) {
					const note = chord[(i * (rand() < 0.2 ? 2 : 1)) % chord.length] + (i >= 4 ? 12 : 0);
					addAt(harmony, at(t0 + i * (beat / 2)), keys(midiToHz(note), beat * 2.5, decay), 0.18, (i % 2) * 0.4 - 0.2);
				}
				addAt(harmony, at(t0), pad(chord.map(midiToHz), bar, 1200), 0.18);
			} else {
				for (const off of [0, 2.5]) {
					for (const note of chord) addAt(harmony, at(t0 + off * beat), keys(midiToHz(note), beat * 2, decay), 0.07, 0);
				}
			}
		} else if (engine === "upbeat") {
			for (let i = 0; i < 8; i++) {
				if (i % 2 === 0 && rand() < 0.3) continue;
				for (const note of chord) addAt(harmony, at(t0 + i * (beat / 2)), pluck(midiToHz(note + 12), 0.4, rand, 0.99, 0.6), 0.09, 0.3);
			}
			if (section === 1) addAt(harmony, at(t0), pad(chord.map((n) => midiToHz(n + 12)), bar, 2500), 0.12);
		} else if (engine === "epic") {
			addAt(harmony, at(t0), pad(chord.map(midiToHz), bar, 1500), 0.28);
			if (!intro) {
				// Staccato strings in eighths.
				for (let i = 0; i < 8; i++) {
					const s8 = pad([midiToHz(chord[0] + 12), midiToHz(chord[2] + 12)], beat * 0.4, 2800);
					addAt(harmony, at(t0 + i * (beat / 2)), s8, 0.22, i % 2 ? 0.4 : -0.4);
				}
			}
		} else if (engine === "arabic") {
			addAt(harmony, at(t0), pad([midiToHz(50), midiToHz(57)], bar, 900), 0.12);
		}

		// ----- bass
		const root = chord[0] - 24 + (engine === "arabic" ? 12 : 0);
		if (engine === "upbeat") {
			for (let i = 0; i < 8; i++) addAt(bass, at(t0 + i * (beat / 2)), bassNote(midiToHz(root + (i % 2 ? 12 : 0)), beat * 0.45, "saw"), 0.32);
		} else if (engine === "epic") {
			addAt(bass, at(t0), bassNote(midiToHz(root), bar * 0.95, "saw"), 0.38);
		} else if (engine !== "calm") {
			addAt(bass, at(t0), bassNote(midiToHz(root), beat * 1.8), 0.42);
			addAt(bass, at(t0 + 2.5 * beat), bassNote(midiToHz(root + (rand() < 0.5 ? 7 : 0)), beat * 1.2), 0.35);
		}

		// ----- melody (from the 3rd bar on, follows the motif)
		if (!intro && (engine !== "lofi" || section === 1 || b % 4 >= 2)) {
			const notes = engine === "arabic" ? 8 : engine === "epic" ? 4 : 6;
			const step = bar / notes;
			for (let i = 0; i < notes; i++) {
				if (rand() < (engine === "arabic" ? 0.1 : 0.25)) continue;
				const degree = (motif[(i + b * (section + 1)) % motif.length] + (section ? 2 : 0)) % scale.length;
				const note = scale[degree] + (engine === "epic" ? 0 : transpose) + (engine === "calm" ? 12 : 0);
				const length = step * (rand() < 0.3 ? 2 : 1);
				const voice =
					engine === "arabic"
						? pluck(midiToHz(note), length + 0.4, rand, 0.997, 0.55)
						: engine === "upbeat"
							? lead(midiToHz(note + 12), length * 0.9, "square")
							: engine === "calm"
								? keys(midiToHz(note), length * 2, 1.5)
								: lead(midiToHz(note), length * 0.95, "triangle");
				addAt(melody, at(t0 + i * step), voice, engine === "arabic" ? 0.42 : engine === "calm" ? 0.2 : 0.15, engine === "arabic" ? -0.15 : 0.1);
			}
		}
	}

	// ----- mix
	const left = new Float32Array(totalSamples);
	const right = new Float32Array(totalSamples);
	const parts: Array<[Track, number]> = [
		[drums, 1],
		[harmony, 1],
		[bass, 1],
		[melody, 1],
	];
	for (const [part, gain] of parts) {
		for (let i = 0; i < totalSamples; i++) {
			left[i] += part.left[i] * gain;
			right[i] += part.right[i] * gain;
		}
	}
	if (engine === "lofi") {
		// Warm tape tone and a little vinyl crackle.
		for (const data of [left, right]) runBiquad(designBiquad("lowpass", 5500, 0, 0.7, MUSIC_RATE), data);
		for (let i = 0; i < totalSamples; i++) {
			if (rand() < 0.0004) {
				const c = (rand() - 0.5) * 0.12;
				left[i] += c;
				right[i] += c;
			}
		}
	}
	// Gentle bus compression (soft clip) and fades.
	let peak = 0;
	for (let i = 0; i < totalSamples; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
	const drive = peak > 0 ? 1.6 / peak : 1;
	const fadeIn = seconds(0.8);
	const fadeOut = Math.min(seconds(2.5), Math.floor(totalSamples / 3));
	let outPeak = 0;
	for (let i = 0; i < totalSamples; i++) {
		const env = Math.min(1, i / fadeIn) * Math.min(1, (totalSamples - 1 - i) / fadeOut);
		left[i] = Math.tanh(left[i] * drive) * env;
		right[i] = Math.tanh(right[i] * drive) * env;
		outPeak = Math.max(outPeak, Math.abs(left[i]), Math.abs(right[i]));
	}
	const target = 10 ** (-1.5 / 20);
	if (outPeak > 0) {
		const g = target / outPeak;
		for (let i = 0; i < totalSamples; i++) {
			left[i] *= g;
			right[i] *= g;
		}
	}
	return [left, right];
}
