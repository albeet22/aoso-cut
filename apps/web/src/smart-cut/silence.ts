// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Finds quiet pauses in speech by loudness (signal processing only). */

export interface SilenceOptions {
	/** Anything quieter than this (dBFS) counts as silence. */
	thresholdDb: number;
	/** Only pauses at least this long (seconds) are cut. */
	minSilence: number;
	/** Seconds of the pause kept next to speech so words aren't clipped. */
	padding: number;
}

export const DEFAULT_SILENCE: SilenceOptions = { thresholdDb: -40, minSilence: 0.5, padding: 0.12 };

const WINDOW = 0.01;

/** Loudness in dBFS of each 10 ms window. */
export function loudnessWindows(samples: Float32Array, rate: number): Float32Array {
	const size = Math.max(1, Math.round(rate * WINDOW));
	const count = Math.ceil(samples.length / size);
	const out = new Float32Array(count);
	for (let w = 0; w < count; w++) {
		let sum = 0;
		const from = w * size;
		const to = Math.min(samples.length, from + size);
		for (let i = from; i < to; i++) sum += samples[i] * samples[i];
		const rms = Math.sqrt(sum / Math.max(1, to - from));
		out[w] = 20 * Math.log10(rms + 1e-9);
	}
	return out;
}

/**
 * Silent ranges in seconds, measured from the start of `samples`, already
 * shrunk by the padding. A pause touching the start or end is cut fully on
 * that side.
 */
export function findSilences(
	samples: Float32Array,
	rate: number,
	options: SilenceOptions = DEFAULT_SILENCE,
): Array<[number, number]> {
	const db = loudnessWindows(samples, rate);
	const total = samples.length / rate;
	const ranges: Array<[number, number]> = [];
	let runStart = -1;
	const flush = (endIndex: number) => {
		if (runStart < 0) return;
		const startSec = runStart * WINDOW;
		const endSec = Math.min(total, endIndex * WINDOW);
		runStart = -1;
		if (endSec - startSec < options.minSilence) return;
		const a = startSec <= 0 ? 0 : startSec + options.padding;
		const b = endSec >= total - 1e-6 ? total : endSec - options.padding;
		if (b - a >= 0.05) ranges.push([a, b]);
	};
	for (let w = 0; w < db.length; w++) {
		if (db[w] < options.thresholdDb) {
			if (runStart < 0) runStart = w;
		} else flush(w);
	}
	flush(db.length);
	return ranges;
}

/** A suggested threshold: a little above the quietest steady level of the clip. */
export function suggestThreshold(samples: Float32Array, rate: number): number {
	const db = Array.from(loudnessWindows(samples, rate), (v) => Math.max(-100, v));
	if (db.length === 0) return DEFAULT_SILENCE.thresholdDb;
	db.sort((a, b) => a - b);
	const floor = db[Math.floor(db.length * 0.1)];
	const speech = db[Math.floor(db.length * 0.9)];
	// Between the background noise and the voice, but always well below the voice.
	const value = Math.min(floor + (speech - floor) * 0.35, speech - 12);
	return Math.round(Math.min(-20, Math.max(-60, value)));
}
