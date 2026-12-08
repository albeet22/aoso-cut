// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Smart audio without AI: a three-band equaliser, loudness normalisation
 * (ITU-R BS.1770 style measurement) and ducking music under voices found by
 * a level detector. All plain DSP, run the same way for preview and export.
 */

export interface AudioEq {
	/** Gains in dB, -12..12. */
	low: number;
	mid: number;
	high: number;
}

export interface AudioLoudness {
	/** Gain applied to reach the target, dB. */
	gainDb: number;
	/** Measured loudness before the gain, LUFS. */
	measured: number;
}

export interface AudioDuck {
	/** How far to turn down while voices play, dB (positive). */
	amount: number;
	/** Where voices play, timeline seconds, sorted and non-overlapping. */
	intervals: Array<[number, number]>;
}

export const EQ_LIMIT_DB = 12;
export const LOUDNESS_TARGET = -14;
export const DEFAULT_DUCK_DB = 12;
const DUCK_ATTACK = 0.2;
const DUCK_RELEASE = 0.5;

export const EQ_PRESETS: Array<{ id: string; name: string; eq: AudioEq }> = [
	{ id: "voice", name: "Clear voice", eq: { low: -4, mid: 2, high: 4 } },
	{ id: "podcast", name: "Podcast", eq: { low: -2, mid: 3, high: 2 } },
	{ id: "bass", name: "Bass boost", eq: { low: 6, mid: 0, high: 0 } },
	{ id: "warm", name: "Warm", eq: { low: 3, mid: 0, high: -3 } },
	{ id: "bright", name: "Bright", eq: { low: 0, mid: 0, high: 5 } },
	{ id: "lofi", name: "Lo-fi", eq: { low: -8, mid: 3, high: -9 } },
];

export function hasEq(eq: AudioEq | undefined | null): eq is AudioEq {
	return Boolean(eq && (Math.abs(eq.low) > 0.05 || Math.abs(eq.mid) > 0.05 || Math.abs(eq.high) > 0.05));
}

export function eqKey(eq: AudioEq | undefined | null): string {
	return hasEq(eq) ? `${eq.low.toFixed(1)}/${eq.mid.toFixed(1)}/${eq.high.toFixed(1)}` : "flat";
}

// ---------------------------------------------------------------- biquads

interface Biquad {
	b0: number;
	b1: number;
	b2: number;
	a1: number;
	a2: number;
}

type BiquadType = "lowshelf" | "highshelf" | "peaking" | "highpass" | "lowpass";

/** RBJ audio-EQ-cookbook coefficients, normalised so a0 = 1. */
export function designBiquad(type: BiquadType, f0: number, gainDb: number, q: number, fs: number): Biquad {
	const A = 10 ** (gainDb / 40);
	const w0 = (2 * Math.PI * Math.min(f0, fs * 0.49)) / fs;
	const cos = Math.cos(w0);
	const sin = Math.sin(w0);
	const alpha = sin / (2 * q);
	let b0: number;
	let b1: number;
	let b2: number;
	let a0: number;
	let a1: number;
	let a2: number;
	switch (type) {
		case "peaking":
			b0 = 1 + alpha * A;
			b1 = -2 * cos;
			b2 = 1 - alpha * A;
			a0 = 1 + alpha / A;
			a1 = -2 * cos;
			a2 = 1 - alpha / A;
			break;
		case "lowshelf": {
			const s = 2 * Math.sqrt(A) * alpha;
			b0 = A * (A + 1 - (A - 1) * cos + s);
			b1 = 2 * A * (A - 1 - (A + 1) * cos);
			b2 = A * (A + 1 - (A - 1) * cos - s);
			a0 = A + 1 + (A - 1) * cos + s;
			a1 = -2 * (A - 1 + (A + 1) * cos);
			a2 = A + 1 + (A - 1) * cos - s;
			break;
		}
		case "highshelf": {
			const s = 2 * Math.sqrt(A) * alpha;
			b0 = A * (A + 1 + (A - 1) * cos + s);
			b1 = -2 * A * (A - 1 + (A + 1) * cos);
			b2 = A * (A + 1 + (A - 1) * cos - s);
			a0 = A + 1 - (A - 1) * cos + s;
			a1 = 2 * (A - 1 - (A + 1) * cos);
			a2 = A + 1 - (A - 1) * cos - s;
			break;
		}
		case "highpass":
			b0 = (1 + cos) / 2;
			b1 = -(1 + cos);
			b2 = (1 + cos) / 2;
			a0 = 1 + alpha;
			a1 = -2 * cos;
			a2 = 1 - alpha;
			break;
		default:
			b0 = (1 - cos) / 2;
			b1 = 1 - cos;
			b2 = (1 - cos) / 2;
			a0 = 1 + alpha;
			a1 = -2 * cos;
			a2 = 1 - alpha;
	}
	return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Filters `data` in place (transposed direct form II). */
export function runBiquad(f: Biquad, data: Float32Array): void {
	let z1 = 0;
	let z2 = 0;
	for (let i = 0; i < data.length; i++) {
		const x = data[i];
		const y = f.b0 * x + z1;
		z1 = f.b1 * x - f.a1 * y + z2;
		z2 = f.b2 * x - f.a2 * y;
		data[i] = y;
	}
}

// ---------------------------------------------------------------- equaliser

export function eqFilters(eq: AudioEq, sampleRate: number): Biquad[] {
	const clampDb = (v: number) => Math.max(-EQ_LIMIT_DB, Math.min(EQ_LIMIT_DB, Number.isFinite(v) ? v : 0));
	const filters: Biquad[] = [];
	if (Math.abs(eq.low) > 0.05) filters.push(designBiquad("lowshelf", 120, clampDb(eq.low), 0.707, sampleRate));
	if (Math.abs(eq.mid) > 0.05) filters.push(designBiquad("peaking", 1000, clampDb(eq.mid), 0.8, sampleRate));
	if (Math.abs(eq.high) > 0.05) filters.push(designBiquad("highshelf", 8000, clampDb(eq.high), 0.707, sampleRate));
	return filters;
}

/** Applies the equaliser to channel data in place. */
export function eqChannels(channels: Float32Array[], sampleRate: number, eq: AudioEq): void {
	const filters = eqFilters(eq, sampleRate);
	for (const data of channels) for (const f of filters) runBiquad(f, data);
}

/** A copy of `buffer` with the equaliser applied (browser only). */
export function applyEq(buffer: AudioBuffer, eq: AudioEq | undefined | null): AudioBuffer {
	if (!hasEq(eq)) return buffer;
	const out = new AudioBuffer({
		length: buffer.length,
		numberOfChannels: buffer.numberOfChannels,
		sampleRate: buffer.sampleRate,
	});
	const channels: Float32Array[] = [];
	for (let c = 0; c < buffer.numberOfChannels; c++) {
		channels.push(new Float32Array(buffer.getChannelData(c)));
	}
	eqChannels(channels, buffer.sampleRate, eq);
	channels.forEach((data, c) => out.copyToChannel(data as Float32Array<ArrayBuffer>, c));
	return out;
}

// ---------------------------------------------------------------- loudness

/** Integrated loudness in LUFS (K-weighting, 400 ms blocks, two gates). */
export function measureLoudness(channels: Float32Array[], sampleRate: number): number {
	if (channels.length === 0 || channels[0].length === 0) return Number.NEGATIVE_INFINITY;
	const shelf = designBiquad("highshelf", 1681.97, 3.9998, 0.7072, sampleRate);
	const highpass = designBiquad("highpass", 38.135, 0, 0.5003, sampleRate);
	const weighted = channels.slice(0, 2).map((data) => {
		const copy = new Float32Array(data);
		runBiquad(shelf, copy);
		runBiquad(highpass, copy);
		return copy;
	});
	const block = Math.round(sampleRate * 0.4);
	const hop = Math.round(sampleRate * 0.1);
	const length = weighted[0].length;
	const powers: number[] = [];
	for (let start = 0; start + block <= Math.max(block, length); start += hop) {
		let sum = 0;
		for (const data of weighted) {
			let s = 0;
			const end = Math.min(length, start + block);
			for (let i = start; i < end; i++) s += data[i] * data[i];
			sum += s / block;
		}
		powers.push(sum);
		if (start + block >= length) break;
	}
	const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
	const absolute = powers.filter((p) => p > 0 && lufs(p) > -70);
	if (absolute.length === 0) return Number.NEGATIVE_INFINITY;
	const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
	const threshold = lufs(mean(absolute)) - 10;
	const relative = absolute.filter((p) => lufs(p) > threshold);
	return lufs(mean(relative.length ? relative : absolute));
}

/** Gain (dB) to bring a clip to the target, limited to ±20 dB. */
export function loudnessGain(measured: number, target = LOUDNESS_TARGET): number {
	if (!Number.isFinite(measured)) return 0;
	return Math.max(-20, Math.min(20, target - measured));
}

// ---------------------------------------------------------------- voices and ducking

/**
 * Seconds where a voice (or any foreground sound) plays, from the level in
 * the speech band against the clip's own background level.
 */
export function detectVoiceIntervals(mono: Float32Array, sampleRate: number): Array<[number, number]> {
	const band = new Float32Array(mono);
	runBiquad(designBiquad("highpass", 200, 0, 0.707, sampleRate), band);
	runBiquad(designBiquad("lowpass", 3800, 0, 0.707, sampleRate), band);
	const hop = Math.max(1, Math.round(sampleRate * 0.03));
	const levels: number[] = [];
	for (let start = 0; start < band.length; start += hop) {
		let s = 0;
		const end = Math.min(band.length, start + hop);
		for (let i = start; i < end; i++) s += band[i] * band[i];
		levels.push(10 * Math.log10(s / Math.max(1, end - start) + 1e-12));
	}
	if (levels.length === 0) return [];
	const sorted = [...levels].sort((a, b) => a - b);
	const floor = sorted[Math.floor(sorted.length * 0.1)];
	const threshold = Math.max(floor + 12, -50);
	const frame = hop / sampleRate;
	const raw: Array<[number, number]> = [];
	let open = -1;
	levels.forEach((level, i) => {
		if (level > threshold) {
			if (open < 0) open = i;
		} else if (open >= 0) {
			raw.push([open * frame, i * frame]);
			open = -1;
		}
	});
	if (open >= 0) raw.push([open * frame, levels.length * frame]);
	return tidyIntervals(raw, 0.35, 0.2);
}

/** Sorts, joins gaps shorter than `joinGap` and drops pieces shorter than `minLength`. */
export function tidyIntervals(
	intervals: Array<[number, number]>,
	joinGap = 0.35,
	minLength = 0.2,
): Array<[number, number]> {
	const sorted = intervals
		.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
		.map(([a, b]) => [a, b] as [number, number])
		.sort((x, y) => x[0] - y[0]);
	const merged: Array<[number, number]> = [];
	for (const item of sorted) {
		const last = merged[merged.length - 1];
		if (last && item[0] - last[1] < joinGap) last[1] = Math.max(last[1], item[1]);
		else merged.push(item);
	}
	return merged.filter(([a, b]) => b - a >= minLength);
}

/** Gain multiplier (0..1) for a ducked clip at a timeline time in seconds. */
export function duckMultiplier(duck: AudioDuck | undefined, time: number): number {
	if (!duck || duck.intervals.length === 0 || duck.amount <= 0) return 1;
	const floor = 10 ** (-Math.min(40, duck.amount) / 20);
	const list = duck.intervals;
	// First interval that ends after time - release.
	let lo = 0;
	let hi = list.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (list[mid][1] + DUCK_RELEASE < time) lo = mid + 1;
		else hi = mid;
	}
	let envelope = 0;
	for (let i = lo; i < list.length && list[i][0] - DUCK_ATTACK <= time; i++) {
		const [a, b] = list[i];
		let e: number;
		if (time >= a && time <= b) e = 1;
		else if (time < a) e = 1 - (a - time) / DUCK_ATTACK;
		else e = 1 - (time - b) / DUCK_RELEASE;
		envelope = Math.max(envelope, Math.min(1, Math.max(0, e)));
		if (envelope === 1) break;
	}
	return 1 - (1 - floor) * envelope;
}
