// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Runs auto reframe on a video clip and turns the path into keyframes. */
import { upsertPathKeyframe } from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import type { MediaAsset } from "@/media/types";
import { getClipTimeAtSourceTime } from "@/retime";
import type { VideoElement } from "@/timeline";
import { resolveAnimationTarget } from "@/timeline/animation-targets";
import { TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import { readFrames, sourceSpan } from "./analyze";
import type { GrayFrame } from "./core";
import { bestWindowCenter, cameraPath, columnInterest, cropFraction } from "./reframe";

const KEYS_PER_SECOND = 5;

export async function analyzeReframe({
	element,
	asset,
	canvas,
	onProgress,
	isCancelled,
}: {
	element: VideoElement;
	asset: MediaAsset;
	canvas: { width: number; height: number };
	onProgress: (p: number) => void;
	isCancelled: () => boolean;
}): Promise<{ times: number[]; centers: number[]; fraction: number }> {
	const source = { width: asset.width || 1920, height: asset.height || 1080 };
	const fraction = cropFraction(source, canvas);
	const { from, to } = sourceSpan(element, asset);
	const times: number[] = [];
	const raw: number[] = [];
	let prev: GrayFrame | null = null;
	for await (const { time, frame, progress } of readFrames({ asset, from, to, isCancelled })) {
		raw.push(bestWindowCenter(columnInterest(prev, frame), fraction));
		times.push(time);
		prev = frame;
		onProgress(progress);
	}
	if (times.length < 2) throw new Error("The clip is too short to reframe");
	// The first frame has no motion yet; borrow the second frame's choice.
	raw[0] = raw[1];
	return { times, centers: cameraPath(raw, fraction, 8, 0.05), fraction };
}

/** New params and animations that fill the canvas and pan with the path. */
export function reframeElement({
	element,
	asset,
	canvas,
	times,
	centers,
}: {
	element: VideoElement;
	asset: MediaAsset;
	canvas: { width: number; height: number };
	times: number[];
	centers: number[];
}): { params: VideoElement["params"]; animations: ElementAnimations | undefined } {
	const source = { width: asset.width || 1920, height: asset.height || 1080 };
	const contain = Math.min(canvas.width / source.width, canvas.height / source.height);
	const cover = Math.max(canvas.width / source.width, canvas.height / source.height);
	const scale = cover / contain;
	const shown = source.width * cover;
	const limit = Math.max(0, (shown - canvas.width) / 2);
	const params = {
		...element.params,
		"transform.scaleX": scale,
		"transform.scaleY": scale,
		"transform.positionY": 0,
	};
	let animations: ElementAnimations | undefined = element.animations ? { ...element.animations } : undefined;
	if (animations) delete animations["transform.positionX"];
	const target = resolveAnimationTarget({ element: { ...element, params }, path: "transform.positionX" });
	if (!target) return { params, animations };
	let lastKey = Number.NEGATIVE_INFINITY;
	times.forEach((seconds, i) => {
		const sourceTicks = seconds * TICKS_PER_SECOND - element.trimStart;
		if (sourceTicks < 0) return;
		const clipTime = getClipTimeAtSourceTime({ sourceTime: sourceTicks, retime: element.retime });
		if (clipTime > element.duration) return;
		const isLast = i === times.length - 1;
		if (!isLast && clipTime - lastKey < TICKS_PER_SECOND / KEYS_PER_SECOND) return;
		lastKey = clipTime;
		const x = Math.max(-limit, Math.min(limit, (0.5 - centers[i]) * shown));
		animations = upsertPathKeyframe({
			animations,
			propertyPath: "transform.positionX",
			time: Math.round(clipTime) as MediaTime,
			value: Math.round(x * 10) / 10,
			interpolation: "linear",
			channelLayout: target.channelLayout,
			coerceValue: target.coerceValue,
		});
	});
	return { params, animations };
}
