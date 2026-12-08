// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Speed curves: the playback speed changes along a clip (CapCut-style ramps).
 *
 * A curve is a list of points over the clip's source footage, x = 0..1 from
 * its first to its last source frame and y = speed at that point (0.1..10),
 * joined by straight lines. `spanTicks` is the length of source footage the
 * curve is laid over; it always equals the clip's visible source span (trim
 * and split keep it in step).
 *
 * Time maps are tabulated: for source position u, clip time is the integral
 * of 1 / speed. Everything below works in "span units", i.e. as fractions of
 * the source span, so callers can use ticks or seconds alike.
 */

export interface SpeedCurvePoint {
	x: number;
	y: number;
}

export interface SpeedCurve {
	/** Preset id the curve came from, if any (shown in the UI). */
	preset?: string;
	points: SpeedCurvePoint[];
	/** Source footage the curve covers, in ticks. */
	spanTicks: number;
}

export const MIN_CURVE_SPEED = 0.1;
export const MAX_CURVE_SPEED = 10;
const STEPS = 512;

export interface SpeedCurvePreset {
	id: string;
	name: string;
	points: SpeedCurvePoint[];
}

const p = (x: number, y: number): SpeedCurvePoint => ({ x, y });

export const SPEED_CURVE_PRESETS: SpeedCurvePreset[] = [
	{
		id: "montage",
		name: "Montage",
		points: [p(0, 1), p(0.18, 1), p(0.3, 3.5), p(0.42, 0.6), p(0.58, 0.6), p(0.7, 3.5), p(0.82, 1), p(1, 1)],
	},
	{ id: "hero", name: "Hero", points: [p(0, 1.5), p(0.35, 1.5), p(0.45, 0.3), p(0.6, 0.3), p(0.7, 1.5), p(1, 1.5)] },
	{ id: "bullet", name: "Bullet", points: [p(0, 3), p(0.4, 3), p(0.47, 0.2), p(0.58, 0.2), p(0.65, 3), p(1, 3)] },
	{ id: "jump", name: "Jump cut", points: [p(0, 1), p(0.4, 1), p(0.45, 6), p(0.55, 6), p(0.6, 1), p(1, 1)] },
	{ id: "flash-in", name: "Flash in", points: [p(0, 5), p(0.3, 5), p(0.5, 1), p(1, 1)] },
	{ id: "flash-out", name: "Flash out", points: [p(0, 1), p(0.5, 1), p(0.7, 5), p(1, 5)] },
	{ id: "ramp-up", name: "Speed up", points: [p(0, 0.5), p(1, 3)] },
	{ id: "ramp-down", name: "Slow down", points: [p(0, 3), p(1, 0.5)] },
];

function clampSpeed(value: number): number {
	if (!Number.isFinite(value)) return 1;
	return Math.min(MAX_CURVE_SPEED, Math.max(MIN_CURVE_SPEED, value));
}

/** Sorted, clamped points that always cover x = 0 and x = 1. */
export function normalizePoints(points: SpeedCurvePoint[]): SpeedCurvePoint[] {
	const clean = points
		.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
		.map((point) => ({ x: Math.min(1, Math.max(0, point.x)), y: clampSpeed(point.y) }))
		.sort((a, b) => a.x - b.x);
	if (clean.length === 0) return [p(0, 1), p(1, 1)];
	if (clean[0].x > 0) clean.unshift({ x: 0, y: clean[0].y });
	if (clean[clean.length - 1].x < 1) clean.push({ x: 1, y: clean[clean.length - 1].y });
	return clean;
}

/** Speed at source position u (0..1). */
export function speedAt(points: SpeedCurvePoint[], u: number): number {
	const pts = normalizePoints(points);
	if (u <= pts[0].x) return pts[0].y;
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1];
		const b = pts[i];
		if (u <= b.x) {
			const span = b.x - a.x;
			const t = span > 1e-9 ? (u - a.x) / span : 1;
			return a.y + (b.y - a.y) * t;
		}
	}
	return pts[pts.length - 1].y;
}

interface CurveTable {
	/** Clip time (span units) at u = k / STEPS. */
	clip: Float64Array;
	firstSpeed: number;
	lastSpeed: number;
}

const tables = new WeakMap<SpeedCurvePoint[], CurveTable>();

function tableFor(points: SpeedCurvePoint[]): CurveTable {
	const cached = tables.get(points);
	if (cached) return cached;
	const clip = new Float64Array(STEPS + 1);
	let previous = 1 / speedAt(points, 0);
	for (let k = 1; k <= STEPS; k++) {
		const current = 1 / speedAt(points, k / STEPS);
		clip[k] = clip[k - 1] + ((previous + current) / 2) * (1 / STEPS);
		previous = current;
	}
	const table = {
		clip,
		firstSpeed: speedAt(points, 0),
		lastSpeed: speedAt(points, 1),
	};
	tables.set(points, table);
	return table;
}

/** Clip length for the whole span, as a fraction of the span. */
export function curveDurationFactor(points: SpeedCurvePoint[]): number {
	return tableFor(points).clip[STEPS];
}

/** Clip time (span units) at source position `source` (span units). */
export function clipAtSource(points: SpeedCurvePoint[], source: number): number {
	const table = tableFor(points);
	if (source <= 0) return source / table.firstSpeed;
	if (source >= 1) return table.clip[STEPS] + (source - 1) / table.lastSpeed;
	const position = source * STEPS;
	const k = Math.floor(position);
	const fraction = position - k;
	return table.clip[k] + (table.clip[k + 1] - table.clip[k]) * fraction;
}

/** Source position (span units) at clip time `clip` (span units). */
export function sourceAtClip(points: SpeedCurvePoint[], clip: number): number {
	const table = tableFor(points);
	const total = table.clip[STEPS];
	if (clip <= 0) return clip * table.firstSpeed;
	if (clip >= total) return 1 + (clip - total) * table.lastSpeed;
	let low = 0;
	let high = STEPS;
	while (high - low > 1) {
		const mid = (low + high) >> 1;
		if (table.clip[mid] <= clip) low = mid;
		else high = mid;
	}
	const a = table.clip[low];
	const b = table.clip[high];
	const fraction = b > a ? (clip - a) / (b - a) : 0;
	return (low + fraction) / STEPS;
}

/** The part of a curve between source positions `from` and `to`, rescaled to 0..1. */
export function cropCurvePoints(
	points: SpeedCurvePoint[],
	from: number,
	to: number,
): SpeedCurvePoint[] {
	const start = Math.max(0, Math.min(1, from));
	const end = Math.max(start + 1e-6, Math.min(1, to));
	const width = end - start;
	const inner = normalizePoints(points)
		.filter((point) => point.x > start && point.x < end)
		.map((point) => ({ x: (point.x - start) / width, y: point.y }));
	return [p(0, speedAt(points, start)), ...inner, p(1, speedAt(points, end))];
}

/** The same curve played back to front (for reversed clips). */
export function mirrorCurvePoints(points: SpeedCurvePoint[]): SpeedCurvePoint[] {
	return normalizePoints(points)
		.map((point) => ({ x: 1 - point.x, y: point.y }))
		.sort((a, b) => a.x - b.x);
}

export function buildCurveFromPreset({
	presetId,
	spanTicks,
}: {
	presetId: string;
	spanTicks: number;
}): SpeedCurve | null {
	const preset = SPEED_CURVE_PRESETS.find((item) => item.id === presetId);
	if (!preset) return null;
	return { preset: preset.id, points: preset.points.map((point) => ({ ...point })), spanTicks };
}
