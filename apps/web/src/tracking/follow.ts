// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Makes a text, sticker or picture follow a tracked object with position keyframes. */
import { upsertPathKeyframe } from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import { getClipTimeAtSourceTime } from "@/retime";
import type { TimelineElement, VideoElement } from "@/timeline";
import { resolveAnimationTarget } from "@/timeline/animation-targets";
import { TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import { croppedSize, insideCrop } from "@/crop/crop";
import type { TrackingData } from "./types";

/** At most this many keyframes per second. */
const KEYS_PER_SECOND = 10;

function num(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Where the tracked point is on the canvas (px from the centre) at each
 * sample, with timeline times in ticks. Uses the video clip's base position
 * and size.
 */
export function trackedPointsOnCanvas({
	video,
	tracking,
	source,
	canvas,
}: {
	video: VideoElement;
	tracking: TrackingData;
	source: { width: number; height: number };
	canvas: { width: number; height: number };
}): Array<{ time: number; x: number; y: number }> {
	const left = croppedSize(source, video.crop);
	const contain = Math.min(canvas.width / left.width, canvas.height / left.height);
	const scaleX = num(video.params["transform.scaleX"], 1);
	const scaleY = num(video.params["transform.scaleY"], scaleX);
	const width = left.width * contain * scaleX;
	const height = left.height * contain * scaleY;
	const posX = num(video.params["transform.positionX"], 0);
	const posY = num(video.params["transform.positionY"], 0);
	const points: Array<{ time: number; x: number; y: number }> = [];
	tracking.times.forEach((seconds, i) => {
		const sourceTicks = seconds * TICKS_PER_SECOND - video.trimStart;
		if (sourceTicks < 0) return;
		const time = video.startTime + getClipTimeAtSourceTime({ sourceTime: sourceTicks, retime: video.retime });
		if (time > video.startTime + video.duration) return;
		const at = insideCrop({ x: tracking.x[i], y: tracking.y[i] }, video.crop);
		points.push({ time, x: posX + (at.x - 0.5) * width, y: posY + (at.y - 0.5) * height });
	});
	return points;
}

/**
 * New animations for `target` so it keeps its current offset from the
 * tracked point. Returns null if the clips don't overlap in time.
 */
export function followAnimations({
	target,
	points,
}: {
	target: TimelineElement;
	points: Array<{ time: number; x: number; y: number }>;
}): ElementAnimations | null {
	const inside = points.filter((p) => p.time >= target.startTime && p.time <= target.startTime + target.duration);
	if (inside.length < 2) return null;
	const thinned: typeof inside = [];
	const minGap = TICKS_PER_SECOND / KEYS_PER_SECOND;
	for (const p of inside) {
		if (thinned.length === 0 || p.time - thinned[thinned.length - 1].time >= minGap - 1) thinned.push(p);
	}
	const last = inside[inside.length - 1];
	if (thinned[thinned.length - 1] !== last) thinned.push(last);

	const baseX = num(target.params["transform.positionX"], 0);
	const baseY = num(target.params["transform.positionY"], 0);
	const offsetX = baseX - thinned[0].x;
	const offsetY = baseY - thinned[0].y;

	// Start from the clip's animations without any old position keys.
	let animations: ElementAnimations | undefined = target.animations ? { ...target.animations } : undefined;
	if (animations) {
		delete animations["transform.positionX"];
		delete animations["transform.positionY"];
	}
	const targetX = resolveAnimationTarget({ element: target, path: "transform.positionX" });
	const targetY = resolveAnimationTarget({ element: target, path: "transform.positionY" });
	if (!targetX || !targetY) return null;
	for (const p of thinned) {
		const time = Math.round(p.time - target.startTime) as MediaTime;
		animations = upsertPathKeyframe({
			animations,
			propertyPath: "transform.positionX",
			time,
			value: Math.round((p.x + offsetX) * 10) / 10,
			interpolation: "linear",
			channelLayout: targetX.channelLayout,
			coerceValue: targetX.coerceValue,
		});
		animations = upsertPathKeyframe({
			animations,
			propertyPath: "transform.positionY",
			time,
			value: Math.round((p.y + offsetY) * 10) / 10,
			interpolation: "linear",
			channelLayout: targetY.channelLayout,
			coerceValue: targetY.coerceValue,
		});
	}
	return animations ?? null;
}
