// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Auto reframe: turns a wide video into a tall (or square) one by moving
 * the crop to where the action is. "Action" = movement between frames plus
 * a little detail, measured per column. No AI.
 */
import type { GrayFrame } from "./core";
import { smoothPath } from "./core";

/** How interesting each column is (0..). */
export function columnInterest(prev: GrayFrame | null, frame: GrayFrame): Float32Array {
	const { width, height, data } = frame;
	const scores = new Float32Array(width);
	for (let y = 1; y < height - 1; y += 2) {
		const row = y * width;
		for (let x = 1; x < width - 1; x++) {
			const i = row + x;
			const detail = Math.abs(data[i + 1] - data[i - 1]) + Math.abs(data[i + width] - data[i - width]);
			const motion = prev ? Math.abs(data[i] - prev.data[i]) : 0;
			scores[x] += motion * 3 + detail * 0.4;
		}
	}
	return scores;
}

/** Centre (0..1) of the window `fraction` wide that holds the most interest. */
export function bestWindowCenter(scores: Float32Array, fraction: number): number {
	const n = scores.length;
	const size = Math.max(1, Math.min(n, Math.round(n * fraction)));
	if (size >= n) return 0.5;
	let sum = 0;
	for (let i = 0; i < size; i++) sum += scores[i];
	let best = sum;
	let bestStart = 0;
	for (let start = 1; start + size <= n; start++) {
		sum += scores[start + size - 1] - scores[start - 1];
		if (sum > best) {
			best = sum;
			bestStart = start;
		}
	}
	// Nothing interesting: stay in the middle.
	if (best <= 1e-6) return 0.5;
	return (bestStart + size / 2) / n;
}

/**
 * A calm camera path from raw centres: small jitters are ignored (dead
 * zone), then the path is smoothed. Values stay where the crop fits.
 */
export function cameraPath(centers: number[], fraction: number, sigma = 6, deadZone = 0.04): number[] {
	const half = fraction / 2;
	const held: number[] = [];
	let current = centers[0] ?? 0.5;
	for (const c of centers) {
		if (Math.abs(c - current) > deadZone) current = c - Math.sign(c - current) * deadZone;
		held.push(current);
	}
	return smoothPath(held, sigma).map((c) => Math.max(half, Math.min(1 - half, c)));
}

/** Visible fraction of the source width when a source fills a canvas by height. */
export function cropFraction(source: { width: number; height: number }, canvas: { width: number; height: number }): number {
	const cover = Math.max(canvas.width / source.width, canvas.height / source.height);
	return Math.min(1, canvas.width / (source.width * cover));
}
