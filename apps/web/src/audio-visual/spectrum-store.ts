// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The project's sound, analysed into loudness per frequency band over time,
 * for graphics that move with the audio. Filled by ./analyze.ts.
 */
export interface SpectrumData {
	/** Frames per second of the analysis. */
	fps: number;
	bands: number;
	/** frames × bands values, 0..1. */
	values: Float32Array;
	frames: number;
}

let current: SpectrumData | null = null;
let currentKey = "";

export function setSpectrum(key: string, data: SpectrumData | null): void {
	currentKey = key;
	current = data;
}

export function spectrumKey(): string {
	return currentKey;
}

/**
 * `count` band levels at a timeline time (seconds), regrouped from the stored
 * bands and blended between neighbouring frames. Zeros when there's no sound.
 */
export function spectrumAt(seconds: number, count: number): Float32Array {
	const out = new Float32Array(Math.max(1, count));
	const data = current;
	if (!data || data.frames === 0 || !Number.isFinite(seconds)) return out;
	const position = Math.max(0, seconds * data.fps);
	const f0 = Math.min(data.frames - 1, Math.floor(position));
	const f1 = Math.min(data.frames - 1, f0 + 1);
	const mix = position - Math.floor(position);
	for (let i = 0; i < out.length; i++) {
		const from = Math.floor((i * data.bands) / out.length);
		const to = Math.max(from + 1, Math.floor(((i + 1) * data.bands) / out.length));
		let sum = 0;
		for (let b = from; b < to; b++) {
			sum += data.values[f0 * data.bands + b] * (1 - mix) + data.values[f1 * data.bands + b] * mix;
		}
		out[i] = sum / (to - from);
	}
	return out;
}
