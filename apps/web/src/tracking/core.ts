// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Motion tracking and stabilisation with classic image matching (no AI):
 * normalised cross-correlation of a small patch for tracking, and median
 * block matching between frames for camera shake. Works on small grey
 * frames; everything here is pure and tested.
 */

export interface GrayFrame {
	width: number;
	height: number;
	data: Float32Array;
}

/** Grey values 0..1 from RGBA bytes. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): GrayFrame {
	const data = new Float32Array(width * height);
	for (let i = 0, p = 0; i < data.length; i++, p += 4) {
		data[i] = (rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114) / 255;
	}
	return { width, height, data };
}

/** A square patch centred on (cx, cy), clamped inside the frame. */
export function cutPatch(frame: GrayFrame, cx: number, cy: number, size: number): Float32Array {
	const half = Math.floor(size / 2);
	const out = new Float32Array(size * size);
	for (let y = 0; y < size; y++) {
		const fy = Math.min(frame.height - 1, Math.max(0, Math.round(cy) - half + y));
		for (let x = 0; x < size; x++) {
			const fx = Math.min(frame.width - 1, Math.max(0, Math.round(cx) - half + x));
			out[y * size + x] = frame.data[fy * frame.width + fx];
		}
	}
	return out;
}

function stats(values: Float32Array): { mean: number; norm: number } {
	let sum = 0;
	for (const v of values) sum += v;
	const mean = sum / values.length;
	let sq = 0;
	for (const v of values) sq += (v - mean) * (v - mean);
	return { mean, norm: Math.sqrt(sq) };
}

/**
 * Best match of `patch` (size×size) near (cx, cy) within `radius` px.
 * Returns the centre and the correlation score (-1..1).
 */
export function matchPatch(
	frame: GrayFrame,
	patch: Float32Array,
	size: number,
	cx: number,
	cy: number,
	radius: number,
	step = 1,
): { x: number; y: number; score: number } {
	const half = Math.floor(size / 2);
	const p = stats(patch);
	let best = { x: cx, y: cy, score: -2 };
	const window = new Float32Array(size * size);
	const x0 = Math.round(cx);
	const y0 = Math.round(cy);
	for (let dy = -radius; dy <= radius; dy += step) {
		for (let dx = -radius; dx <= radius; dx += step) {
			const px = x0 + dx;
			const py = y0 + dy;
			if (px - half < 0 || py - half < 0 || px + half >= frame.width || py + half >= frame.height) continue;
			let sum = 0;
			for (let y = 0; y < size; y++) {
				const row = (py - half + y) * frame.width + (px - half);
				for (let x = 0; x < size; x++) {
					const v = frame.data[row + x];
					window[y * size + x] = v;
					sum += v;
				}
			}
			const mean = sum / window.length;
			let cross = 0;
			let sq = 0;
			for (let i = 0; i < window.length; i++) {
				const w = window[i] - mean;
				cross += w * (patch[i] - p.mean);
				sq += w * w;
			}
			const denom = Math.sqrt(sq) * p.norm;
			const score = denom > 1e-6 ? cross / denom : -1;
			if (score > best.score) best = { x: px, y: py, score };
		}
	}
	return best;
}

export interface Tracker {
	/** Feed the next frame; returns the object's centre in that frame. */
	next: (frame: GrayFrame) => { x: number; y: number; score: number };
}

/**
 * Follows the patch around (x, y) of the first frame. The search is coarse
 * then fine, and the template adapts slowly so lighting changes don't lose it.
 */
export function createTracker(first: GrayFrame, x: number, y: number, size: number, radius: number): Tracker {
	const template = cutPatch(first, x, y, size);
	const original = template.slice();
	let cx = x;
	let cy = y;
	let vx = 0;
	let vy = 0;
	return {
		next(frame) {
			// Predict with the last motion, search coarse then refine.
			const px = cx + vx;
			const py = cy + vy;
			const coarse = matchPatch(frame, template, size, px, py, radius, 2);
			const fine = matchPatch(frame, template, size, coarse.x, coarse.y, 2, 1);
			if (fine.score > 0.5) {
				vx = (fine.x - cx) * 0.7 + vx * 0.3;
				vy = (fine.y - cy) * 0.7 + vy * 0.3;
				cx = fine.x;
				cy = fine.y;
				// Adapt, but stay anchored to the first look of the object.
				const current = cutPatch(frame, cx, cy, size);
				for (let i = 0; i < template.length; i++) {
					template[i] = template[i] * 0.85 + current[i] * 0.1 + original[i] * 0.05;
				}
			} else {
				// Lost for now: keep drifting with the last motion.
				cx = px;
				cy = py;
				vx *= 0.8;
				vy *= 0.8;
			}
			return { x: cx, y: cy, score: fine.score };
		},
	};
}

/** Camera shift between two frames (how far `next` moved vs `prev`), in px. */
export function estimateShift(prev: GrayFrame, next: GrayFrame, radius = 12): { dx: number; dy: number } {
	const size = Math.max(9, Math.round(Math.min(prev.width, prev.height) / 8) | 1);
	const dxs: number[] = [];
	const dys: number[] = [];
	const cols = 4;
	const rows = 3;
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			const x = ((c + 0.5) / cols) * prev.width;
			const y = ((r + 0.5) / rows) * prev.height;
			const patch = cutPatch(prev, x, y, size);
			if (stats(patch).norm < 0.5) continue; // flat sky or wall: no information
			const coarse = matchPatch(next, patch, size, x, y, radius, 2);
			const fine = matchPatch(next, patch, size, coarse.x, coarse.y, 2, 1);
			if (fine.score < 0.6) continue;
			dxs.push(fine.x - Math.round(x));
			dys.push(fine.y - Math.round(y));
		}
	}
	if (dxs.length === 0) return { dx: 0, dy: 0 };
	return { dx: median(dxs), dy: median(dys) };
}

export function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >> 1;
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Gaussian-smoothed copy of a path (edges handled by clamping). */
export function smoothPath(values: number[], sigma: number): number[] {
	if (sigma <= 0) return values.slice();
	const radius = Math.ceil(sigma * 3);
	const weights: number[] = [];
	for (let k = -radius; k <= radius; k++) weights.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
	return values.map((_, i) => {
		let sum = 0;
		let total = 0;
		for (let k = -radius; k <= radius; k++) {
			const j = Math.min(values.length - 1, Math.max(0, i + k));
			const w = weights[k + radius];
			sum += values[j] * w;
			total += w;
		}
		return sum / total;
	});
}

/**
 * From per-frame shifts to corrections: the camera path is accumulated,
 * smoothed, and each frame is moved by (smooth - actual). Also returns the
 * zoom needed so the moved frame still covers the screen.
 */
export function stabilizationCorrections(
	shifts: Array<{ dx: number; dy: number }>,
	width: number,
	height: number,
	sigma: number,
): { dx: number[]; dy: number[]; zoom: number } {
	const px: number[] = [0];
	const py: number[] = [0];
	for (let i = 1; i < shifts.length; i++) {
		px.push(px[i - 1] + shifts[i].dx);
		py.push(py[i - 1] + shifts[i].dy);
	}
	const sx = smoothPath(px, sigma);
	const sy = smoothPath(py, sigma);
	// Never move a frame by more than 8% of its size; bigger moves are real
	// camera moves, and correcting them would need a huge zoom.
	const limitX = width * 0.08;
	const limitY = height * 0.08;
	const dx = px.map((v, i) => Math.max(-limitX, Math.min(limitX, sx[i] - v)));
	const dy = py.map((v, i) => Math.max(-limitY, Math.min(limitY, sy[i] - v)));
	const maxX = Math.max(0, ...dx.map(Math.abs));
	const maxY = Math.max(0, ...dy.map(Math.abs));
	const zoom = 1 + Math.max((2 * maxX) / width, (2 * maxY) / height);
	return { dx, dy, zoom };
}

/** Linear interpolation of a sampled value at time t (times ascending). */
export function sampleAt(times: number[], values: number[], t: number): number {
	if (times.length === 0) return 0;
	if (t <= times[0]) return values[0];
	const last = times.length - 1;
	if (t >= times[last]) return values[last];
	let lo = 0;
	let hi = last;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (times[mid] <= t) lo = mid;
		else hi = mid;
	}
	const f = (t - times[lo]) / (times[hi] - times[lo] || 1);
	return values[lo] + (values[hi] - values[lo]) * f;
}
