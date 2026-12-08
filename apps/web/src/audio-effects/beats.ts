// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Beat detection for music (signal processing only, no machine learning):
 *  1. onset strength: rise of the log-magnitude spectrum frame to frame;
 *  2. tempo: autocorrelation of that envelope, weighted towards ~120 BPM;
 *  3. beats: dynamic programming that rewards strong onsets spaced one beat apart.
 */

const TARGET_RATE = 11025;
const FRAME = 1024;
const HOP = 256;
const MIN_BPM = 60;
const MAX_BPM = 200;
const TIGHTNESS = 100;
/** Minimum onset contrast for music with a beat (see onsetEnvelope). */
const MIN_CONTRAST = 1.5;

export interface BeatAnalysis {
	bpm: number;
	/** Beat times in seconds from the start of the analysed audio. */
	beats: number[];
}

function downsample(samples: Float32Array, rate: number): { data: Float32Array; rate: number } {
	const factor = Math.max(1, Math.floor(rate / TARGET_RATE));
	if (factor === 1) return { data: samples, rate };
	const length = Math.floor(samples.length / factor);
	const data = new Float32Array(length);
	for (let i = 0; i < length; i++) {
		let sum = 0;
		for (let k = 0; k < factor; k++) sum += samples[i * factor + k];
		data[i] = sum / factor;
	}
	return { data, rate: rate / factor };
}

/** In-place radix-2 FFT. */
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

/** Onset strength per hop (spectral flux on log magnitudes). Exported for tests. */
export function onsetEnvelope(
	samples: Float32Array,
	rate: number,
): { envelope: Float32Array; frameRate: number; contrast: number } {
	const { data, rate: r } = downsample(samples, rate);
	const frames = Math.max(0, Math.floor((data.length - FRAME) / HOP) + 1);
	const envelope = new Float32Array(frames);
	const window = new Float64Array(FRAME);
	for (let i = 0; i < FRAME; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME);
	const bins = FRAME / 2;
	// Group bins into log-spaced bands (like a mel spectrogram): noise averages
	// out inside a band, while drum hits raise whole bands at once.
	const BANDS = 24;
	const edges: number[] = [];
	const lowHz = 40;
	const highHz = Math.min(5000, r / 2);
	for (let b = 0; b <= BANDS; b++) {
		const hz = lowHz * (highHz / lowHz) ** (b / BANDS);
		edges.push(Math.max(1, Math.min(bins, Math.round((hz / (r / 2)) * bins))));
	}
	const re = new Float64Array(FRAME);
	const im = new Float64Array(FRAME);
	const energies = new Float64Array(frames * BANDS);
	let loudest = 0;
	for (let f = 0; f < frames; f++) {
		const offset = f * HOP;
		for (let i = 0; i < FRAME; i++) {
			re[i] = data[offset + i] * window[i];
			im[i] = 0;
		}
		fft(re, im);
		for (let b = 0; b < BANDS; b++) {
			let energy = 0;
			const end = Math.max(edges[b] + 1, edges[b + 1]);
			for (let k = edges[b]; k < end; k++) energy += re[k] * re[k] + im[k] * im[k];
			energy /= end - edges[b];
			energies[f * BANDS + b] = energy;
			if (energy > loudest) loudest = energy;
		}
	}
	// 60 dB of range below the loudest moment: near-silent bands don't count.
	const floor = loudest * 1e-6 + 1e-12;
	for (let f = 1; f < frames; f++) {
		let flux = 0;
		for (let b = 0; b < BANDS; b++) {
			const rise =
				Math.log(energies[f * BANDS + b] + floor) - Math.log(energies[(f - 1) * BANDS + b] + floor);
			if (rise > 0) flux += rise;
		}
		envelope[f] = flux;
	}
	// Remove the slowly changing level so only sudden rises remain.
	const half = Math.max(1, Math.round((r / HOP) * 0.25));
	const out = new Float32Array(frames);
	let max = 0;
	for (let f = 0; f < frames; f++) {
		let sum = 0;
		let count = 0;
		for (let k = Math.max(0, f - half); k <= Math.min(frames - 1, f + half); k++) {
			sum += envelope[k];
			count++;
		}
		out[f] = Math.max(0, envelope[f] - sum / count);
		max = Math.max(max, out[f]);
	}
	// Contrast: how far the strong onsets rise above the usual flux. Hits in
	// music stand far above it; a held tone or steady noise does not.
	const raw = Array.from(envelope).sort((a, b) => a - b);
	const rawMedian = raw[Math.floor(raw.length * 0.5)] ?? 0;
	const peaks = Array.from(out).sort((a, b) => a - b);
	const peak = peaks[Math.floor(peaks.length * 0.97)] ?? 0;
	const contrast = peak / (rawMedian + 1);
	if (max > 0) for (let f = 0; f < frames; f++) out[f] /= max;
	return { envelope: out, frameRate: r / HOP, contrast };
}

/** Beat period in frames from the envelope's autocorrelation. Exported for tests. */
export function estimatePeriod(envelope: Float32Array, frameRate: number): number {
	const minLag = Math.max(1, Math.floor((frameRate * 60) / MAX_BPM));
	const maxLag = Math.min(envelope.length - 1, Math.ceil((frameRate * 60) / MIN_BPM));
	let bestLag = Math.round((frameRate * 60) / 120);
	let bestScore = -Infinity;
	for (let lag = minLag; lag <= maxLag; lag++) {
		let sum = 0;
		for (let i = lag; i < envelope.length; i++) sum += envelope[i] * envelope[i - lag];
		const bpm = (frameRate * 60) / lag;
		// Prefer common tempos: log-Gaussian around 120 BPM.
		const weight = Math.exp(-0.5 * (Math.log2(bpm / 120) / 1.0) ** 2);
		const score = (sum / (envelope.length - lag)) * weight;
		if (score > bestScore) {
			bestScore = score;
			bestLag = lag;
		}
	}
	// Refine to a fractional lag with a parabola through the neighbours.
	return bestLag;
}

/** Beat frames by dynamic programming (Ellis 2007). Exported for tests. */
export function trackBeats(envelope: Float32Array, period: number): number[] {
	const n = envelope.length;
	if (n === 0 || period < 1) return [];
	const score = new Float64Array(n);
	const back = new Int32Array(n).fill(-1);
	const minPrev = Math.round(period / 2);
	const maxPrev = Math.round(period * 2);
	for (let t = 0; t < n; t++) {
		let best = 0;
		let bestFrom = -1;
		for (let p = t - maxPrev; p <= t - minPrev; p++) {
			if (p < 0) continue;
			const penalty = TIGHTNESS * Math.log((t - p) / period) ** 2;
			const candidate = score[p] - penalty;
			if (bestFrom === -1 || candidate > best) {
				best = candidate;
				bestFrom = p;
			}
		}
		score[t] = envelope[t] + (bestFrom === -1 ? 0 : Math.max(0, best));
		back[t] = bestFrom !== -1 && best > 0 ? bestFrom : -1;
	}
	// Start from the best-scoring frame within the last period.
	let end = n - 1;
	for (let t = Math.max(0, n - Math.round(period)); t < n; t++) {
		if (score[t] > score[end]) end = t;
	}
	const beats: number[] = [];
	for (let t = end; t >= 0; t = back[t]) {
		beats.push(t);
		if (back[t] === -1) break;
	}
	return beats.reverse();
}

/** Detects tempo and beats in mono samples. */
export function analyzeBeats(samples: Float32Array, sampleRate: number): BeatAnalysis {
	const { envelope, frameRate, contrast } = onsetEnvelope(samples, sampleRate);
	if (envelope.length < 8) return { bpm: 0, beats: [] };
	// A steady sound (speech hum, a held note) has no clear onsets.
	if (contrast < MIN_CONTRAST) return { bpm: 0, beats: [] };
	const sorted = Array.from(envelope).sort((a, b) => a - b);
	const typical = sorted[Math.floor(sorted.length * 0.5)];
	const period = estimatePeriod(envelope, frameRate);
	const frames = trackBeats(envelope, period);
	// Most beats should land on a real onset; otherwise the "beat" is noise.
	const onBeat = frames.filter((frame) => envelope[frame] > typical * 3 + 0.05).length;
	const seconds = envelope.length / frameRate;
	if (frames.length < 4 || onBeat < frames.length * 0.5 || frames.length < seconds * 0.4) {
		return { bpm: 0, beats: [] };
	}
	// A rise shows up once the hit is well inside the Hann window: about three
	// quarters of a frame after the frame starts (measured on click tracks).
	const latency = (FRAME * 0.75) / (frameRate * HOP);
	const beats = frames.map((frame) => Math.max(0, frame / frameRate + latency));
	// Tempo from the median spacing of the tracked beats (finer than one lag step).
	const gaps = beats.slice(1).map((time, i) => time - beats[i]).sort((a, b) => a - b);
	const median = gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)] : period / frameRate;
	const mean =
		gaps.filter((gap) => Math.abs(gap - median) < median * 0.2).reduce((a, b) => a + b, 0) /
		Math.max(1, gaps.filter((gap) => Math.abs(gap - median) < median * 0.2).length);
	return {
		bpm: Math.round((60 / (mean || median)) * 10) / 10,
		beats,
	};
}

/** Mixes an AudioBuffer down to mono. */
export function toMono(buffer: AudioBuffer): Float32Array {
	const mono = new Float32Array(buffer.length);
	for (let c = 0; c < buffer.numberOfChannels; c++) {
		const data = buffer.getChannelData(c);
		for (let i = 0; i < data.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
	}
	return mono;
}
