// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Colour match (pure, tested): makes one clip's colours resemble another's by
 * matching each channel's distribution (histogram matching). The result is
 * written as red, green and blue curves, so it stays editable in Curves.
 */
import type { CurvePoint, GradeCurves } from "@/grade/types";

export type Histograms = [Float64Array, Float64Array, Float64Array];

export function emptyHistograms(): Histograms {
	return [new Float64Array(256), new Float64Array(256), new Float64Array(256)];
}

/** Adds RGBA pixels (as from getImageData) to the histograms. */
export function addPixels(hist: Histograms, data: Uint8ClampedArray | Uint8Array): void {
	for (let i = 0; i < data.length; i += 4) {
		if (data[i + 3] < 8) continue;
		hist[0][data[i]]++;
		hist[1][data[i + 1]]++;
		hist[2][data[i + 2]]++;
	}
}

function cdf(hist: Float64Array): Float64Array {
	const out = new Float64Array(256);
	let total = 0;
	for (let i = 0; i < 256; i++) total += hist[i];
	let run = 0;
	for (let i = 0; i < 256; i++) {
		run += hist[i];
		out[i] = total > 0 ? run / total : i / 255;
	}
	return out;
}

/** For each source level 0..255, the reference level at the same rank. */
export function matchChannel(source: Float64Array, reference: Float64Array): Float64Array {
	const s = cdf(source);
	const r = cdf(reference);
	const map = new Float64Array(256);
	const low = (c: Float64Array) => Math.max(0, c.findIndex((v) => v > 0.005));
	const high = (c: Float64Array) => {
		const i = c.findIndex((v) => v >= 0.995);
		return i < 0 ? 255 : i;
	};
	const sLow = low(s);
	const sHigh = Math.max(sLow + 1, high(s));
	const rLow = low(r);
	const rHigh = Math.max(rLow + 1, high(r));
	let j = 0;
	for (let i = 0; i < 256; i++) {
		if (i < sLow) {
			// Below anything in the picture: scale toward the reference's darkest.
			map[i] = sLow > 0 ? (i * rLow) / sLow : rLow;
			continue;
		}
		if (i > sHigh) {
			map[i] = rHigh + ((i - sHigh) * (255 - rHigh)) / Math.max(1, 255 - sHigh);
			continue;
		}
		while (j < 255 && r[j] < s[i]) j++;
		map[i] = Math.max(rLow, Math.min(rHigh, j));
	}
	return map;
}

/**
 * Curve points for a channel mapping, eased toward "no change" by
 * `strength` (0..1) and kept rising and gentle so noise isn't amplified.
 */
export function mapToCurve(map: Float64Array, strength: number, points = 9): CurvePoint[] {
	const out: CurvePoint[] = [];
	let lastY = -1;
	for (let k = 0; k < points; k++) {
		const x = k / (points - 1);
		const level = Math.round(x * 255);
		// Average a small neighbourhood for a steadier curve.
		let sum = 0;
		let n = 0;
		for (let d = -6; d <= 6; d++) {
			const i = Math.max(0, Math.min(255, level + d));
			sum += map[i];
			n++;
		}
		const matched = sum / n / 255;
		let y = x + (matched - x) * strength;
		// Limit how far any point moves, and keep the curve rising.
		y = Math.max(x - 0.35, Math.min(x + 0.35, y));
		y = Math.max(lastY + 0.005, Math.min(1, Math.max(0, y)));
		lastY = y;
		out.push({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
	}
	return out;
}

export function matchCurves(source: Histograms, reference: Histograms, strength = 1): GradeCurves {
	const channels = ["red", "green", "blue"] as const;
	const curves: GradeCurves = {};
	channels.forEach((channel, c) => {
		curves[channel] = mapToCurve(matchChannel(source[c], reference[c]), strength);
	});
	return curves;
}
