// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Automatic zoom for screen recordings (pure, tested). Where the pointer
 * travels somewhere and then stays put (clicking, typing, pointing), the
 * picture zooms in on that spot, then eases back out when it moves on.
 */
import type { CursorSample } from "@/desktop/bridge";

export interface ZoomSegment {
	start: number;
	end: number;
	/** Focus point, 0..1 across the recording. */
	x: number;
	y: number;
}

export interface AutoZoomOptions {
	/** Recording length in seconds. */
	duration: number;
	/** Pointer slower than this (screen widths per second) counts as resting. */
	restSpeed?: number;
	/** Seconds the pointer must rest before a zoom. */
	minRest?: number;
	/** Seconds of easing in and out. */
	ease?: number;
}

const STEP = 0.1;

/** Pointer position every 0.1s (held between samples). */
export function resampleCursor(samples: CursorSample[], duration: number): CursorSample[] {
	const sorted = samples.filter((s) => Number.isFinite(s.t)).sort((a, b) => a.t - b.t);
	if (sorted.length === 0) return [];
	const out: CursorSample[] = [];
	let j = 0;
	for (let t = 0; t <= duration + 1e-9; t += STEP) {
		while (j + 1 < sorted.length && sorted[j + 1].t <= t) j++;
		const s = sorted[j];
		out.push({ t: Math.round(t * 10) / 10, x: Math.min(1, Math.max(0, s.x)), y: Math.min(1, Math.max(0, s.y)) });
	}
	return out;
}

export function planAutoZoom(samples: CursorSample[], options: AutoZoomOptions): ZoomSegment[] {
	const restSpeed = options.restSpeed ?? 0.06;
	const minRest = options.minRest ?? 0.8;
	const ease = options.ease ?? 0.5;
	const path = resampleCursor(samples, options.duration);
	if (path.length < 3) return [];

	// Resting spans.
	const rests: Array<{ start: number; end: number; x: number; y: number }> = [];
	let runStart = -1;
	const close = (endIndex: number) => {
		if (runStart < 0) return;
		const span = path.slice(runStart, endIndex + 1);
		const start = path[runStart].t;
		const end = path[endIndex].t;
		if (end - start >= minRest) {
			rests.push({
				start,
				end,
				x: span.reduce((a, p) => a + p.x, 0) / span.length,
				y: span.reduce((a, p) => a + p.y, 0) / span.length,
			});
		}
		runStart = -1;
	};
	for (let i = 1; i < path.length; i++) {
		const speed = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) / STEP;
		if (speed < restSpeed) {
			if (runStart < 0) runStart = i - 1;
		} else {
			close(i - 1);
		}
	}
	close(path.length - 1);

	// A rest counts only after the pointer went somewhere (not at the very start,
	// not where it already was).
	const segments: ZoomSegment[] = [];
	let previous: { x: number; y: number } | null = null;
	for (const rest of rests) {
		const travelled = previous ? Math.hypot(rest.x - previous.x, rest.y - previous.y) : 1;
		previous = rest;
		if (rest.start < 0.5 && segments.length === 0 && travelled === 1) continue;
		if (travelled < 0.04 && segments.length > 0) {
			segments[segments.length - 1].end = Math.min(options.duration, rest.end + 0.2);
			continue;
		}
		segments.push({
			start: Math.max(0, rest.start - 0.3),
			end: Math.min(options.duration, rest.end + 0.2),
			x: rest.x,
			y: rest.y,
		});
	}

	// Close neighbours join: stay zoomed and pan instead of zooming out and in.
	const merged: ZoomSegment[] = [];
	for (const segment of segments) {
		const last = merged[merged.length - 1];
		if (last && segment.start - last.end < ease * 2) {
			if (Math.hypot(segment.x - last.x, segment.y - last.y) < 0.2) {
				last.end = segment.end;
				continue;
			}
			// Far apart: keep both, but meet in the middle so they don't overlap.
			const middle = (last.end + segment.start) / 2;
			last.end = Math.max(last.start + 0.2, middle);
			segment.start = Math.max(middle, segment.start - 0.0);
		}
		merged.push({ ...segment });
	}
	return merged.filter((s) => s.end - s.start >= 0.6);
}

export interface ZoomKey {
	time: number;
	scale: number;
	x: number;
	y: number;
}

/**
 * Keyframes for an element showing the recording at `baseScale` (1 = fits the
 * canvas). Offsets keep the picture's edge out of view.
 */
export function zoomKeyframes(
	segments: ZoomSegment[],
	{
		zoom = 1.8,
		ease = 0.5,
		canvas,
		source,
		baseScale = 1,
	}: {
		zoom?: number;
		ease?: number;
		canvas: { width: number; height: number };
		source: { width: number; height: number };
		baseScale?: number;
	},
): ZoomKey[] {
	const contain = Math.min(canvas.width / source.width, canvas.height / source.height);
	const shownW = source.width * contain;
	const shownH = source.height * contain;
	const focus = (s: ZoomSegment) => {
		const scale = baseScale * zoom;
		const spareX = Math.max(0, (shownW * scale - canvas.width) / 2);
		const spareY = Math.max(0, (shownH * scale - canvas.height) / 2);
		const x = Math.max(-spareX, Math.min(spareX, (0.5 - s.x) * shownW * scale));
		const y = Math.max(-spareY, Math.min(spareY, (0.5 - s.y) * shownH * scale));
		return { scale, x: Math.round(x), y: Math.round(y) };
	};
	const rest = { scale: baseScale, x: 0, y: 0 };
	const keys: ZoomKey[] = [];
	const push = (time: number, pose: { scale: number; x: number; y: number }) => {
		const t = Math.max(0, Math.round(time * 100) / 100);
		const last = keys[keys.length - 1];
		if (last && t <= last.time) {
			Object.assign(last, pose);
			return;
		}
		keys.push({ time: t, ...pose });
	};
	segments.forEach((segment, i) => {
		const next = segments[i + 1];
		const pose = focus(segment);
		const prev = segments[i - 1];
		const joinedFromPrev = prev && segment.start - prev.end < 0.05;
		if (!joinedFromPrev) push(segment.start, rest);
		push(segment.start + ease, pose);
		push(Math.max(segment.start + ease, segment.end - (next && next.start - segment.end < 0.05 ? ease : 0)), pose);
		if (!next || next.start - segment.end >= 0.05) push(segment.end + ease, rest);
	});
	return keys;
}
