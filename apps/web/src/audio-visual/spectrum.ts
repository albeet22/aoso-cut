// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Mono samples → loudness per frequency band per frame (pure, tested). */
import type { SpectrumData } from "./spectrum-store";

function fft(re: Float64Array, im: Float64Array): void {
	const n = re.length;
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			[re[i], re[j]] = [re[j], re[i]];
			[im[i], im[j]] = [im[j], im[i]];
		}
	}
	for (let len = 2; len <= n; len <<= 1) {
		const angle = (-2 * Math.PI) / len;
		const wr = Math.cos(angle);
		const wi = Math.sin(angle);
		for (let i = 0; i < n; i += len) {
			let cr = 1;
			let ci = 0;
			for (let k = 0; k < len / 2; k++) {
				const a = i + k;
				const b = a + len / 2;
				const tr = re[b] * cr - im[b] * ci;
				const ti = re[b] * ci + im[b] * cr;
				re[b] = re[a] - tr;
				im[b] = im[a] - ti;
				re[a] += tr;
				im[a] += ti;
				const next = cr * wr - ci * wi;
				ci = cr * wi + ci * wr;
				cr = next;
			}
		}
	}
}

export function analyzeSpectrum(
	samples: Float32Array,
	sampleRate: number,
	{ fps = 30, bands = 48, size = 2048, minHz = 40, maxHz = 12000 }: { fps?: number; bands?: number; size?: number; minHz?: number; maxHz?: number } = {},
): SpectrumData {
	const frames = Math.max(0, Math.ceil((samples.length / sampleRate) * fps));
	const values = new Float32Array(frames * bands);
	const window = new Float64Array(size);
	for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
	// Log-spaced band edges in FFT bins.
	const top = Math.min(maxHz, sampleRate / 2);
	const edges: number[] = [];
	for (let b = 0; b <= bands; b++) {
		const hz = minHz * (top / minHz) ** (b / bands);
		edges.push(Math.max(1, Math.min(size / 2 - 1, Math.round((hz * size) / sampleRate))));
	}
	const re = new Float64Array(size);
	const im = new Float64Array(size);
	const previous = new Float32Array(bands);
	for (let f = 0; f < frames; f++) {
		const centre = Math.round((f / fps) * sampleRate);
		const start = centre - size / 2;
		for (let i = 0; i < size; i++) {
			const index = start + i;
			re[i] = index >= 0 && index < samples.length ? samples[index] * window[i] : 0;
			im[i] = 0;
		}
		fft(re, im);
		for (let b = 0; b < bands; b++) {
			const from = edges[b];
			const to = Math.max(from + 1, edges[b + 1]);
			let power = 0;
			for (let k = from; k < to; k++) power = Math.max(power, re[k] * re[k] + im[k] * im[k]);
			const magnitude = Math.sqrt(power) / (size / 4);
			const db = 20 * Math.log10(magnitude + 1e-9);
			// Higher bands carry less energy in music; tilt them up a little.
			const level = Math.max(0, Math.min(1, (db + 62 + (b / bands) * 10) / 56));
			// Rise at once, fall gently.
			const value = level >= previous[b] ? level : previous[b] * 0.82 + level * 0.18;
			previous[b] = value;
			values[f * bands + b] = value;
		}
	}
	return { fps, bands, values, frames };
}
