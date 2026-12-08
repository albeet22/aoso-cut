import type { RetimeConfig } from "@/timeline";
import { cropCurvePoints } from "./curve";
import { getSourceTimeAtClipTime } from "./resolve";

export function getSourceSpanAtClipTime({
	clipTime,
	retime,
}: {
	clipTime: number;
	retime?: RetimeConfig;
}): number {
	return Math.max(0, getSourceTimeAtClipTime({ clipTime, retime }));
}

/**
 * Retime for each half of a split. A speed curve is cut at the split point so
 * both halves keep playing exactly as before; constant speed is shared.
 * `leftSourceSpan` / `totalSourceSpan` (ticks) give the exact cut position.
 */
export function splitRetimeAtClipTime({
	retime,
	leftSourceSpan,
	totalSourceSpan,
}: {
	retime?: RetimeConfig;
	splitClipTime?: number;
	leftSourceSpan?: number;
	totalSourceSpan?: number;
}): {
	left: RetimeConfig | undefined;
	right: RetimeConfig | undefined;
} {
	const curve = retime?.curve;
	if (!retime || !curve || !leftSourceSpan || !totalSourceSpan || totalSourceSpan <= 0) {
		return { left: retime, right: retime };
	}
	const cut = Math.min(1, Math.max(0, leftSourceSpan / totalSourceSpan));
	return {
		left: {
			...retime,
			curve: {
				...curve,
				points: cropCurvePoints(curve.points, 0, cut),
				spanTicks: leftSourceSpan,
			},
		},
		right: {
			...retime,
			curve: {
				...curve,
				points: cropCurvePoints(curve.points, cut, 1),
				spanTicks: totalSourceSpan - leftSourceSpan,
			},
		},
	};
}

/** Keeps a speed curve laid over the clip's new source span after a trim. */
export function adjustRetimeForTrimChange({
	retime,
	visibleSourceSpan,
}: {
	retime?: RetimeConfig;
	clipTrimTime?: number;
	side?: "start" | "end";
	visibleSourceSpan?: number;
}): RetimeConfig | undefined {
	if (!retime?.curve || !visibleSourceSpan || visibleSourceSpan <= 0) return retime;
	if (retime.curve.spanTicks === visibleSourceSpan) return retime;
	return { ...retime, curve: { ...retime.curve, spanTicks: visibleSourceSpan } };
}
