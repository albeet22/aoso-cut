// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Lines up recordings of the same moment (two cameras, a camera and a
 * separate microphone) by their sound: loudness envelopes are compared with
 * FFT cross-correlation. No AI, and it works with any language or music.
 */

/** Envelope rate: one value per millisecond. */
export const ENVELOPE_RATE = 1000;

/** Rises in loudness at ENVELOPE_RATE (claps, words and hits stand out). */
export function soundEnvelope(mono: Float32Array, sampleRate: number, maxSeconds = 600): Float32Array {
	// Exactly ENVELOPE_RATE frames per second, whatever the sample rate.
	const perFrame = sampleRate / ENVELOPE_RATE;
	const count = Math.min(Math.floor(mono.length / perFrame), maxSeconds * ENVELOPE_RATE);
	const level = new Float32Array(count);
	for (let f = 0; f < count; f++) {
		const start = Math.floor(f * perFrame);
		const end = Math.max(start + 1, Math.floor((f + 1) * perFrame));
		let s = 0;
		for (let i = start; i < end; i++) s += mono[i] * mono[i];
		level[f] = Math.log(1e-6 + s / (end - start));
	}
	// Onsets: positive change in loudness.
	let out: Float32Array = new Float32Array(count);
	for (let f = 1; f < count; f++) out[f] = Math.max(0, level[f] - level[f - 1]);
	// Widen each onset to ~20 ms so recordings a fraction of a millisecond
	// apart (different sample rates, mics at different distances) still match.
	for (let pass = 0; pass < 2; pass++) out = boxBlur(out, 5);
	let mean = 0;
	for (const v of out) mean += v;
	mean /= Math.max(1, count);
	let sq = 0;
	for (let i = 0; i < count; i++) {
		out[i] -= mean;
		sq += out[i] * out[i];
	}
	const norm = Math.sqrt(sq / Math.max(1, count)) || 1;
	for (let i = 0; i < count; i++) out[i] /= norm;
	return out;
}

function boxBlur(data: Float32Array, radius: number): Float32Array {
	const out = new Float32Array(data.length);
	let sum = 0;
	const width = radius * 2 + 1;
	for (let i = -radius; i < data.length + radius; i++) {
		const add = i + radius < data.length && i + radius >= 0 ? data[i + radius] : 0;
		const drop = i - radius - 1 >= 0 && i - radius - 1 < data.length ? data[i - radius - 1] : 0;
		sum += add - drop;
		if (i >= 0 && i < data.length) out[i] = sum / width;
	}
	return out;
}

function fft(re: Float64Array, im: Float64Array, inverse = false): void {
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
		const angle = ((inverse ? 2 : -2) * Math.PI) / len;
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
	if (inverse) {
		for (let i = 0; i < n; i++) {
			re[i] /= n;
			im[i] /= n;
		}
	}
}

export interface AlignResult {
	/** Seconds: something at time t in A happens at t - offset in B. */
	offset: number;
	/** How sure the match is, 0..1 (below ~0.25 means probably not the same event). */
	confidence: number;
}

/** Finds how far B is shifted against A, searching ±maxSeconds. */
export function alignEnvelopes(a: Float32Array, b: Float32Array, maxSeconds = 300): AlignResult {
	const size = 1 << Math.ceil(Math.log2(a.length + b.length + 1));
	const ar = new Float64Array(size);
	const ai = new Float64Array(size);
	const br = new Float64Array(size);
	const bi = new Float64Array(size);
	ar.set(a);
	br.set(b);
	fft(ar, ai);
	fft(br, bi);
	// A · conj(B) → cross-correlation c[k] = Σ a[n] b[n - k]
	for (let i = 0; i < size; i++) {
		const r = ar[i] * br[i] + ai[i] * bi[i];
		const im = ai[i] * br[i] - ar[i] * bi[i];
		ar[i] = r;
		ai[i] = im;
	}
	fft(ar, ai, true);
	const maxLag = Math.min(size / 2 - 1, Math.round(maxSeconds * ENVELOPE_RATE));
	let best = 0;
	let bestValue = Number.NEGATIVE_INFINITY;
	const valueAt = (lag: number) => ar[(lag + size) % size];
	for (let lag = -maxLag; lag <= maxLag; lag++) {
		const v = valueAt(lag);
		if (v > bestValue) {
			bestValue = v;
			best = lag;
		}
	}
	// Confidence: the peak against the overlap length it could reach.
	const overlap = Math.max(1, Math.min(a.length, b.length));
	const confidence = Math.max(0, Math.min(1, bestValue / overlap));
	// Sub-sample refinement with a parabola through the peak.
	const y0 = valueAt(best - 1);
	const y1 = bestValue;
	const y2 = valueAt(best + 1);
	const denom = y0 - 2 * y1 + y2;
	const shift = Math.abs(denom) > 1e-9 ? (0.5 * (y0 - y2)) / denom : 0;
	return { offset: (best + Math.max(-0.5, Math.min(0.5, shift))) / ENVELOPE_RATE, confidence };
}

/**
 * Where clip B must start on the timeline so its sound lines up with clip A.
 * Times in seconds; trims are the source seconds cut from each clip's start.
 */
export function alignedStart({
	aStart,
	aTrim,
	bTrim,
	offset,
}: {
	aStart: number;
	aTrim: number;
	bTrim: number;
	offset: number;
}): number {
	return aStart - aTrim + bTrim + offset;
}
