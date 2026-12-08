// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { CurvePoint } from "./types";

/**
 * A smooth curve through the points that never overshoots between them
 * (monotone cubic, Fritsch–Carlson), so dragging a point can't make the
 * picture flip or band. Returns f(x) for x in 0..1, clamped to 0..1.
 */
export function buildCurve(points: CurvePoint[] | undefined): (x: number) => number {
	const pts = normalizePoints(points);
	if (pts.length < 2) return (x) => clamp01(x);
	const n = pts.length;
	const xs = pts.map((p) => p.x);
	const ys = pts.map((p) => p.y);
	const delta: number[] = [];
	for (let i = 0; i < n - 1; i++) delta.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
	const m: number[] = new Array(n);
	m[0] = delta[0];
	m[n - 1] = delta[n - 2];
	for (let i = 1; i < n - 1; i++) {
		m[i] = delta[i - 1] * delta[i] <= 0 ? 0 : (delta[i - 1] + delta[i]) / 2;
	}
	for (let i = 0; i < n - 1; i++) {
		if (delta[i] === 0) {
			m[i] = 0;
			m[i + 1] = 0;
			continue;
		}
		const a = m[i] / delta[i];
		const b = m[i + 1] / delta[i];
		const s = a * a + b * b;
		if (s > 9) {
			const t = 3 / Math.sqrt(s);
			m[i] = t * a * delta[i];
			m[i + 1] = t * b * delta[i];
		}
	}
	return (x: number) => {
		if (x <= xs[0]) return clamp01(ys[0]);
		if (x >= xs[n - 1]) return clamp01(ys[n - 1]);
		let i = 0;
		while (i < n - 2 && x > xs[i + 1]) i++;
		const h = xs[i + 1] - xs[i];
		const t = (x - xs[i]) / h;
		const t2 = t * t;
		const t3 = t2 * t;
		const y =
			(2 * t3 - 3 * t2 + 1) * ys[i] +
			(t3 - 2 * t2 + t) * h * m[i] +
			(-2 * t3 + 3 * t2) * ys[i + 1] +
			(t3 - t2) * h * m[i + 1];
		return clamp01(y);
	};
}

/** Sorted, clamped, with distinct x values and both ends present. */
export function normalizePoints(points: CurvePoint[] | undefined): CurvePoint[] {
	const sorted = (points ?? [])
		.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
		.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) }))
		.sort((a, b) => a.x - b.x);
	const out: CurvePoint[] = [];
	for (const p of sorted) {
		if (out.length > 0 && p.x - out[out.length - 1].x < 0.01) continue;
		out.push(p);
	}
	if (out.length === 0) return [];
	if (out[0].x > 0) out.unshift({ x: 0, y: out[0].x === 0 ? out[0].y : 0 });
	if (out[out.length - 1].x < 1) out.push({ x: 1, y: 1 });
	return out;
}

export function clamp01(v: number): number {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}
