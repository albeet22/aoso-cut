// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Privacy blur: keeps blur areas on a tracked object. */
import type { ClipFx } from "@/fx/definitions";
import type { TrackingData } from "./types";

export const PRIVACY_TYPES = ["privacy-blur", "privacy-pixelate"] as const;
export type PrivacyType = (typeof PRIVACY_TYPES)[number];

export function isPrivacyFx(fx: ClipFx): boolean {
	return (PRIVACY_TYPES as readonly string[]).includes(fx.type);
}

/** Tracked centre at a source second (linear between samples, held at the ends). */
export function trackedPointAt(tracking: TrackingData, seconds: number): { x: number; y: number } | null {
	const { times, x, y } = tracking;
	if (times.length === 0) return null;
	if (seconds <= times[0]) return { x: x[0], y: y[0] };
	const last = times.length - 1;
	if (seconds >= times[last]) return { x: x[last], y: y[last] };
	let lo = 0;
	let hi = last;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (times[mid] <= seconds) lo = mid;
		else hi = mid;
	}
	const t = (seconds - times[lo]) / Math.max(1e-9, times[hi] - times[lo]);
	return { x: x[lo] + (x[hi] - x[lo]) * t, y: y[lo] + (y[hi] - y[lo]) * t };
}

/** Moves following regions to the tracked object for this frame. */
export function placeFollowingRegions(
	fx: ClipFx[] | undefined,
	tracking: TrackingData | undefined,
	sourceSeconds: number,
): ClipFx[] | undefined {
	if (!fx || !tracking || !fx.some((item) => item.region?.follow)) return fx;
	const point = trackedPointAt(tracking, sourceSeconds);
	if (!point) return fx;
	return fx.map((item) =>
		item.region?.follow ? { ...item, region: { ...item.region, x: point.x, y: point.y } } : item,
	);
}
