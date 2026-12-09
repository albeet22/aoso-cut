// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Video scopes from RGBA pixels: histogram, luma waveform and vectorscope. */

export interface Histogram {
	r: Uint32Array;
	g: Uint32Array;
	b: Uint32Array;
	luma: Uint32Array;
}

/** Rec. 709 luma, 0..255. */
export function luma(r: number, g: number, b: number): number {
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function histogram(pixels: Uint8ClampedArray): Histogram {
	const h: Histogram = {
		r: new Uint32Array(256),
		g: new Uint32Array(256),
		b: new Uint32Array(256),
		luma: new Uint32Array(256),
	};
	for (let i = 0; i + 3 < pixels.length; i += 4) {
		h.r[pixels[i]]++;
		h.g[pixels[i + 1]]++;
		h.b[pixels[i + 2]]++;
		h.luma[Math.round(luma(pixels[i], pixels[i + 1], pixels[i + 2]))]++;
	}
	return h;
}

/**
 * Luma waveform: for every output column, how many pixels sit at each level
 * (row 0 = white at the top). Returns counts, `columns × rows`.
 */
export function waveform(
	pixels: Uint8ClampedArray,
	width: number,
	height: number,
	columns: number,
	rows: number,
): Float32Array {
	const out = new Float32Array(columns * rows);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			const level = luma(pixels[i], pixels[i + 1], pixels[i + 2]) / 255;
			const col = Math.min(columns - 1, Math.floor((x / width) * columns));
			const row = Math.min(rows - 1, Math.round((1 - level) * (rows - 1)));
			out[row * columns + col]++;
		}
	}
	return out;
}

/**
 * Vectorscope: pixel counts on a `size × size` grid of the colour-difference
 * plane (Cb right, Cr up). Grey sits in the centre.
 */
export function vectorscope(pixels: Uint8ClampedArray, size: number): Float32Array {
	const out = new Float32Array(size * size);
	const half = (size - 1) / 2;
	for (let i = 0; i + 3 < pixels.length; i += 4) {
		const r = pixels[i] / 255;
		const g = pixels[i + 1] / 255;
		const b = pixels[i + 2] / 255;
		const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		const cb = (b - y) / 1.8556; // -0.5..0.5
		const cr = (r - y) / 1.5748;
		const x = Math.round(half + cb * 2 * half);
		const v = Math.round(half - cr * 2 * half);
		if (x >= 0 && x < size && v >= 0 && v < size) out[v * size + x]++;
	}
	return out;
}

/** Where a pure colour lands on the vectorscope (0..1 of the size), for target boxes. */
export function vectorTarget(r: number, g: number, b: number): { x: number; y: number } {
	const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return { x: 0.5 + (b - y) / 1.8556, y: 0.5 - (r - y) / 1.5748 };
}
