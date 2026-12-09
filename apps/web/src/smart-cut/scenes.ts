// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Finds shot changes by comparing colour histograms of sampled frames. */

const BINS = 16;

/** Normalised 16-bin histogram per channel (48 numbers) of RGBA pixels. */
export function frameSignature(pixels: Uint8ClampedArray): Float32Array {
	const sig = new Float32Array(BINS * 3);
	let count = 0;
	for (let i = 0; i + 3 < pixels.length; i += 4) {
		sig[pixels[i] >> 4]++;
		sig[BINS + (pixels[i + 1] >> 4)]++;
		sig[BINS * 2 + (pixels[i + 2] >> 4)]++;
		count++;
	}
	if (count > 0) for (let i = 0; i < sig.length; i++) sig[i] /= count;
	return sig;
}

/** 0 for identical pictures, 1 for completely different colours. */
export function signatureDistance(a: Float32Array, b: Float32Array): number {
	let sum = 0;
	for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
	return sum / 6;
}

/**
 * Indexes `i` where a new shot starts between sample i-1 and i. A change
 * counts when it is above `threshold`, stands out from its neighbours, and
 * comes at least `minGap` samples after the previous cut.
 */
export function findCuts(signatures: Float32Array[], threshold = 0.3, minGap = 3): number[] {
	const diffs = signatures.map((sig, i) => (i === 0 ? 0 : signatureDistance(signatures[i - 1], sig)));
	const cuts: number[] = [];
	for (let i = 1; i < diffs.length; i++) {
		const d = diffs[i];
		if (d < threshold) continue;
		const prev = diffs[i - 1] ?? 0;
		const next = diffs[i + 1] ?? 0;
		// A fade or a pan changes every sample a little; a cut is one big jump.
		if (d < Math.max(prev, next) * 1.4 && Math.max(prev, next) > threshold * 0.6) continue;
		if (cuts.length > 0 && i - cuts[cuts.length - 1] < minGap) continue;
		cuts.push(i);
	}
	return cuts;
}
