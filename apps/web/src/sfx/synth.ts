// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Small synthesis toolkit for the built-in sound effects. Everything is
 * generated from oscillators, noise and filters, so the sounds are original
 * and need no files or internet.
 */
import { designBiquad, runBiquad } from "@/audio-effects/smart-audio";

export const SFX_RATE = 44100;

/** Deterministic noise so a sound is identical every time it is made. */
export function makeRandom(seed = 1): () => number {
	let s = seed >>> 0 || 1;
	return () => {
		s ^= s << 13;
		s ^= s >>> 17;
		s ^= s << 5;
		return ((s >>> 0) / 4294967296) * 2 - 1;
	};
}

export function buffer(seconds: number): Float32Array {
	return new Float32Array(Math.max(1, Math.round(seconds * SFX_RATE)));
}

export type Wave = "sine" | "square" | "saw" | "triangle";

function waveAt(wave: Wave, phase: number): number {
	const p = phase - Math.floor(phase);
	switch (wave) {
		case "square":
			return p < 0.5 ? 1 : -1;
		case "saw":
			return 2 * p - 1;
		case "triangle":
			return 1 - 4 * Math.abs(p - 0.5);
		default:
			return Math.sin(2 * Math.PI * p);
	}
}

/**
 * Adds an oscillator to `out` from `start` seconds for `seconds`.
 * `freq` and `gain` take the time (0..1 of the note) and return a value.
 */
export function tone(
	out: Float32Array,
	{
		start = 0,
		seconds,
		freq,
		gain,
		wave = "sine",
	}: {
		start?: number;
		seconds: number;
		freq: number | ((t: number) => number);
		gain: number | ((t: number) => number);
		wave?: Wave;
	},
): void {
	const from = Math.round(start * SFX_RATE);
	const length = Math.round(seconds * SFX_RATE);
	let phase = 0;
	for (let i = 0; i < length && from + i < out.length; i++) {
		const t = i / length;
		const f = typeof freq === "number" ? freq : freq(t);
		const g = typeof gain === "number" ? gain : gain(t);
		phase += f / SFX_RATE;
		out[from + i] += waveAt(wave, phase) * g;
	}
}

/** Adds filtered noise. */
export function noise(
	out: Float32Array,
	{
		start = 0,
		seconds,
		gain,
		seed = 7,
	}: { start?: number; seconds: number; gain: number | ((t: number) => number); seed?: number },
): void {
	const random = makeRandom(seed);
	const from = Math.round(start * SFX_RATE);
	const length = Math.round(seconds * SFX_RATE);
	for (let i = 0; i < length && from + i < out.length; i++) {
		const t = i / length;
		out[from + i] += random() * (typeof gain === "number" ? gain : gain(t));
	}
}

/** A filter whose cutoff moves over time, applied in short blocks. */
export function sweepFilter(
	data: Float32Array,
	type: "lowpass" | "highpass" | "peaking",
	cutoff: (t: number) => number,
	q = 0.9,
	gainDb = 0,
): void {
	const block = 256;
	let z1 = 0;
	let z2 = 0;
	for (let start = 0; start < data.length; start += block) {
		const t = start / data.length;
		const f = designBiquad(type, Math.max(20, Math.min(SFX_RATE * 0.45, cutoff(t))), gainDb, q, SFX_RATE);
		const end = Math.min(data.length, start + block);
		for (let i = start; i < end; i++) {
			const x = data[i];
			const y = f.b0 * x + z1;
			z1 = f.b1 * x - f.a1 * y + z2;
			z2 = f.b2 * x - f.a2 * y;
			data[i] = y;
		}
	}
}

export function filter(data: Float32Array, type: "lowpass" | "highpass" | "peaking", freq: number, q = 0.7, gainDb = 0) {
	runBiquad(designBiquad(type, freq, gainDb, q, SFX_RATE), data);
}

/** Simple room: a few feedback delays mixed in. */
export function room(data: Float32Array, mix = 0.25, size = 1): Float32Array {
	const out = new Float32Array(data);
	const delays = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => Math.round(d * size * SFX_RATE));
	for (const delay of delays) {
		const line = new Float32Array(data.length);
		for (let i = 0; i < data.length; i++) {
			const back = i >= delay ? line[i - delay] : 0;
			line[i] = data[i] + back * 0.72;
			out[i] += line[i] * (mix / delays.length);
		}
	}
	return out;
}

/** Envelope helpers (t is 0..1 over the note). */
export const env = {
	decay: (k: number) => (t: number) => Math.exp(-t * k),
	attackDecay: (attack: number, k: number) => (t: number) =>
		t < attack ? t / attack : Math.exp(-(t - attack) * k),
	swell: (t: number) => Math.sin(Math.PI * t) ** 2,
	rise: (power = 2) => (t: number) => t ** power,
	fadeOut: (from = 0.7) => (t: number) => (t < from ? 1 : 1 - (t - from) / (1 - from)),
};

/** Scales so the loudest sample sits at -1 dBFS. */
export function normalize(channels: Float32Array[], peakDb = -1): Float32Array[] {
	let peak = 0;
	for (const data of channels) for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
	if (peak < 1e-9) return channels;
	const gain = 10 ** (peakDb / 20) / peak;
	for (const data of channels) for (let i = 0; i < data.length; i++) data[i] *= gain;
	return channels;
}

/** Stereo from mono, moving across the field: pan(t) in -1..1. */
export function pan(mono: Float32Array, position: (t: number) => number): Float32Array[] {
	const left = new Float32Array(mono.length);
	const right = new Float32Array(mono.length);
	for (let i = 0; i < mono.length; i++) {
		const p = Math.max(-1, Math.min(1, position(i / mono.length)));
		const angle = ((p + 1) * Math.PI) / 4;
		left[i] = mono[i] * Math.cos(angle);
		right[i] = mono[i] * Math.sin(angle);
	}
	return [left, right];
}

export function mono(data: Float32Array): Float32Array[] {
	return [data, new Float32Array(data)];
}

/** Short fade at both ends so no sound starts or stops with a click. */
export function declick(channels: Float32Array[], seconds = 0.004): Float32Array[] {
	const n = Math.round(seconds * SFX_RATE);
	for (const data of channels) {
		for (let i = 0; i < n && i < data.length; i++) {
			const g = i / n;
			data[i] *= g;
			data[data.length - 1 - i] *= g;
		}
	}
	return channels;
}
