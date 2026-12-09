// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Reads a clip's frames and runs stabilisation or tracking on them. */
import { videoCache } from "@/services/video-cache/service";
import type { MediaAsset } from "@/media/types";
import type { VideoElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import {
	createTracker,
	estimateShift,
	type GrayFrame,
	stabilizationCorrections,
	toGray,
} from "./core";
import type { StabilizeData, StabilizeStrength, TrackingData } from "./types";

/** Frames per second looked at; plenty for camera and object motion. */
const SAMPLE_FPS = 15;
/** Width the frames are analysed at. */
const ANALYSIS_WIDTH = 320;

export class AnalysisCancelled extends Error {}

/** Seconds of the source file the clip uses. */
export function sourceSpan(element: VideoElement, asset: MediaAsset): { from: number; to: number } {
	const from = element.trimStart / TICKS_PER_SECOND;
	const total = asset.duration ?? (element.trimStart + element.duration + element.trimEnd) / TICKS_PER_SECOND;
	const to = Math.max(from + 0.1, total - element.trimEnd / TICKS_PER_SECOND);
	return { from, to };
}

export async function* readFrames({
	asset,
	from,
	to,
	isCancelled,
}: {
	asset: MediaAsset;
	from: number;
	to: number;
	isCancelled: () => boolean;
}): AsyncGenerator<{ time: number; frame: GrayFrame; progress: number }> {
	let canvas: OffscreenCanvas | null = null;
	const step = 1 / SAMPLE_FPS;
	const count = Math.max(2, Math.floor((to - from) * SAMPLE_FPS) + 1);
	for (let i = 0; i < count; i++) {
		if (isCancelled()) throw new AnalysisCancelled();
		const time = Math.min(to - 0.001, from + i * step);
		const wrapped = await videoCache.getFrameAt({
			mediaId: asset.id,
			file: asset.file,
			time,
			streamKey: "aoso-analysis",
			maxSize: 640,
		});
		if (!wrapped) continue;
		const source = wrapped.canvas;
		const width = ANALYSIS_WIDTH;
		const height = Math.max(2, Math.round((source.height / source.width) * width));
		if (!canvas || canvas.width !== width || canvas.height !== height) canvas = new OffscreenCanvas(width, height);
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) throw new Error("Can't read video frames");
		ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
		const pixels = ctx.getImageData(0, 0, width, height);
		yield { time, frame: toGray(pixels.data, width, height), progress: (i + 1) / count };
	}
}

const SIGMA: Record<StabilizeStrength, number> = { light: 4, medium: 10, strong: 22 };

export async function analyzeStabilization({
	element,
	asset,
	strength,
	onProgress,
	isCancelled,
}: {
	element: VideoElement;
	asset: MediaAsset;
	strength: StabilizeStrength;
	onProgress: (p: number) => void;
	isCancelled: () => boolean;
}): Promise<StabilizeData> {
	const { from, to } = sourceSpan(element, asset);
	const times: number[] = [];
	const shifts: Array<{ dx: number; dy: number }> = [];
	let prev: GrayFrame | null = null;
	let width = ANALYSIS_WIDTH;
	let height = ANALYSIS_WIDTH;
	for await (const { time, frame, progress } of readFrames({ asset, from, to, isCancelled })) {
		width = frame.width;
		height = frame.height;
		shifts.push(prev ? estimateShift(prev, frame) : { dx: 0, dy: 0 });
		times.push(time);
		prev = frame;
		onProgress(progress);
	}
	if (times.length < 2) throw new Error("The clip is too short to stabilize");
	const { dx, dy, zoom } = stabilizationCorrections(shifts, width, height, SIGMA[strength]);
	const round = (v: number) => Math.round(v * 1e5) / 1e5;
	return {
		strength,
		times: times.map(round),
		dx: dx.map((v) => round(v / width)),
		dy: dy.map((v) => round(v / height)),
		zoom: round(zoom),
	};
}

/**
 * Follows the object at (x, y) (0..1 of the frame) from `startSeconds`
 * (source time) to the end of the clip. Before the start it stays put.
 */
export async function analyzeTracking({
	element,
	asset,
	startSeconds,
	x,
	y,
	box,
	onProgress,
	isCancelled,
}: {
	element: VideoElement;
	asset: MediaAsset;
	startSeconds: number;
	x: number;
	y: number;
	box: number;
	onProgress: (p: number) => void;
	isCancelled: () => boolean;
}): Promise<TrackingData> {
	const span = sourceSpan(element, asset);
	const from = Math.min(span.to - 0.1, Math.max(span.from, startSeconds));
	const times: number[] = [];
	const xs: number[] = [];
	const ys: number[] = [];
	let tracker: ReturnType<typeof createTracker> | null = null;
	for await (const { time, frame, progress } of readFrames({ asset, from, to: span.to, isCancelled })) {
		if (!tracker) {
			const size = Math.max(9, Math.round((box * frame.width) / 2) * 2 + 1);
			const radius = Math.max(8, Math.round(size * 0.9));
			tracker = createTracker(frame, x * frame.width, y * frame.height, size, radius);
			times.push(time);
			xs.push(x);
			ys.push(y);
		} else {
			const p = tracker.next(frame);
			times.push(time);
			xs.push(p.x / frame.width);
			ys.push(p.y / frame.height);
		}
		onProgress(progress);
	}
	if (times.length < 2) throw new Error("The clip is too short to track");
	const round = (v: number) => Math.round(v * 1e5) / 1e5;
	return { times: times.map(round), x: xs.map(round), y: ys.map(round), box };
}
