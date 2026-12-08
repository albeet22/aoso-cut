import type { RetimeConfig } from "@/timeline";
import { clampRetimeRate } from "@/retime/rate";
import { TICKS_PER_SECOND } from "@/wasm";
import {
	clipAtSource,
	curveDurationFactor,
	sourceAtClip,
	speedAt,
} from "./curve";

/**
 * Units of the times passed in: timeline ticks (renderer, editing commands)
 * or seconds (audio). Only speed curves need to know; constant speed is a
 * plain ratio either way.
 */
export type RetimeUnit = "ticks" | "seconds";

function getSafeRate({ rate }: { rate: number }): number {
	return clampRetimeRate({ rate });
}

function curveSpan(retime: RetimeConfig, unit: RetimeUnit): number | null {
	const curve = retime.curve;
	if (!curve || !(curve.spanTicks > 0) || curve.points.length === 0) return null;
	return unit === "seconds" ? curve.spanTicks / TICKS_PER_SECOND : curve.spanTicks;
}

export function getSourceTimeAtClipTime({
	clipTime,
	retime,
	unit = "ticks",
}: {
	clipTime: number;
	retime?: RetimeConfig;
	unit?: RetimeUnit;
}): number {
	const span = retime ? curveSpan(retime, unit) : null;
	if (retime?.curve && span) {
		return sourceAtClip(retime.curve.points, clipTime / span) * span;
	}
	return clipTime * getSafeRate({ rate: retime?.rate ?? 1 });
}

export function getClipTimeAtSourceTime({
	sourceTime,
	retime,
	unit = "ticks",
}: {
	sourceTime: number;
	retime?: RetimeConfig;
	unit?: RetimeUnit;
}): number {
	const span = retime ? curveSpan(retime, unit) : null;
	if (retime?.curve && span) {
		return clipAtSource(retime.curve.points, sourceTime / span) * span;
	}
	return sourceTime / getSafeRate({ rate: retime?.rate ?? 1 });
}

export function getEffectiveRateAt({
	clipTime = 0,
	retime,
	unit = "ticks",
}: {
	clipTime?: number;
	retime?: RetimeConfig;
	unit?: RetimeUnit;
}): number {
	const span = retime ? curveSpan(retime, unit) : null;
	if (retime?.curve && span) {
		return speedAt(retime.curve.points, sourceAtClip(retime.curve.points, clipTime / span));
	}
	return getSafeRate({ rate: retime?.rate ?? 1 });
}

/**
 * Timeline length for `sourceSpan` of footage. A curve is laid over whatever
 * span it gets (trimming keeps its shape across the clip), so this doesn't
 * depend on the curve's stored span.
 */
export function getTimelineDurationForSourceSpan({
	sourceSpan,
	retime,
}: {
	sourceSpan: number;
	retime?: RetimeConfig;
}): number {
	if (sourceSpan <= 0) {
		return 0;
	}
	if (retime?.curve && retime.curve.points.length > 0) {
		return sourceSpan * curveDurationFactor(retime.curve.points);
	}
	return sourceSpan / getSafeRate({ rate: retime?.rate ?? 1 });
}

export function hasSpeedCurve(retime: RetimeConfig | undefined | null): boolean {
	return Boolean(retime?.curve && retime.curve.points.length > 0);
}
