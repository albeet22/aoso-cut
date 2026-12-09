// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Reads a clip's sound or pictures and returns timeline times for the smart-cut tools. */
import { toMono } from "@/audio-effects/beats";
import { resolveAudioBufferForAsset } from "@/media/audio";
import type { MediaAsset } from "@/media/types";
import { getClipTimeAtSourceTime, getSourceSpanAtClipTime } from "@/retime";
import { videoCache } from "@/services/video-cache/service";
import { isRetimableElement, type TimelineElement } from "@/timeline";
import { AnalysisCancelled } from "@/tracking/analyze";
import { TICKS_PER_SECOND } from "@/wasm";
import { findCuts, frameSignature, signatureDistance } from "./scenes";
import { findSilences, type SilenceOptions, suggestThreshold } from "./silence";

/** The part of the source file the clip shows, in seconds. */
function sourceWindow(element: TimelineElement): { from: number; to: number } {
	const retime = isRetimableElement(element) ? element.retime : undefined;
	const span = getSourceSpanAtClipTime({ clipTime: element.duration, retime });
	const from = (element.trimStart as number) / TICKS_PER_SECOND;
	return { from, to: from + span / TICKS_PER_SECOND };
}

/** Timeline ticks of a source second inside the clip. */
function toTimeline(element: TimelineElement, sourceSeconds: number): number {
	const retime = isRetimableElement(element) ? element.retime : undefined;
	const sourceTicks = sourceSeconds * TICKS_PER_SECOND - (element.trimStart as number);
	return (element.startTime as number) + getClipTimeAtSourceTime({ sourceTime: Math.max(0, sourceTicks), retime });
}

export async function clipMonoSound(
	element: TimelineElement,
	asset: MediaAsset,
): Promise<{ samples: Float32Array; rate: number; offset: number } | null> {
	const context = new AudioContext();
	try {
		const buffer = await resolveAudioBufferForAsset({ asset, audioContext: context });
		if (!buffer) return null;
		const { from, to } = sourceWindow(element);
		const mono = toMono(buffer);
		const a = Math.max(0, Math.floor(from * buffer.sampleRate));
		const b = Math.min(mono.length, Math.ceil(to * buffer.sampleRate));
		return { samples: mono.subarray(a, b), rate: buffer.sampleRate, offset: a / buffer.sampleRate };
	} finally {
		void context.close().catch(() => {});
	}
}

export function suggestSilenceThreshold(sound: { samples: Float32Array; rate: number }): number {
	return suggestThreshold(sound.samples, sound.rate);
}

/** Timeline ranges (ticks) of the pauses in a clip. */
export function silenceRanges(
	element: TimelineElement,
	sound: { samples: Float32Array; rate: number; offset: number },
	options: SilenceOptions,
): Array<[number, number]> {
	return findSilences(sound.samples, sound.rate, options).map(
		([a, b]) => [toTimeline(element, sound.offset + a), toTimeline(element, sound.offset + b)] as [number, number],
	);
}

const SAMPLE_WIDTH = 64;

async function signatureAt(asset: MediaAsset, seconds: number): Promise<Float32Array | null> {
	const frame = await videoCache.getFrameAt({
		mediaId: asset.id,
		file: asset.file,
		time: seconds,
		streamKey: "scene-detect",
		maxSize: 160,
	});
	if (!frame) return null;
	const source = frame.canvas;
	const height = Math.max(1, Math.round((source.height / source.width) * SAMPLE_WIDTH));
	const canvas = new OffscreenCanvas(SAMPLE_WIDTH, height);
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return null;
	ctx.drawImage(source, 0, 0, SAMPLE_WIDTH, height);
	return frameSignature(ctx.getImageData(0, 0, SAMPLE_WIDTH, height).data);
}

/** Timeline times (ticks) where a new shot starts inside the clip. */
export async function sceneCutTimes({
	element,
	asset,
	sensitivity,
	onProgress,
	isCancelled,
}: {
	element: TimelineElement;
	asset: MediaAsset;
	/** 0..1: higher finds more cuts. */
	sensitivity: number;
	onProgress: (value: number) => void;
	isCancelled: () => boolean;
}): Promise<number[]> {
	const { from, to } = sourceWindow(element);
	const length = to - from;
	const step = Math.max(0.2, length / 500);
	const times: number[] = [];
	for (let t = from; t < to - 0.02; t += step) times.push(t);
	const signatures: Float32Array[] = [];
	const kept: number[] = [];
	for (let i = 0; i < times.length; i++) {
		if (isCancelled()) throw new AnalysisCancelled();
		const sig = await signatureAt(asset, times[i]);
		if (sig) {
			signatures.push(sig);
			kept.push(times[i]);
		}
		onProgress((i / times.length) * 0.85);
	}
	const threshold = 0.5 - sensitivity * 0.38;
	const cuts = findCuts(signatures, threshold, Math.max(2, Math.round(0.8 / step)));
	const result: number[] = [];
	for (let n = 0; n < cuts.length; n++) {
		if (isCancelled()) throw new AnalysisCancelled();
		const i = cuts[n];
		// Narrow the change down to about one frame.
		let lo = kept[i - 1];
		let hi = kept[i];
		const left = signatures[i - 1];
		const right = signatures[i];
		for (let k = 0; k < 4 && hi - lo > 1 / 30; k++) {
			const mid = (lo + hi) / 2;
			const sig = await signatureAt(asset, mid);
			if (!sig) break;
			if (signatureDistance(sig, left) < signatureDistance(sig, right)) lo = mid;
			else hi = mid;
		}
		result.push(toTimeline(element, hi));
		onProgress(0.85 + ((n + 1) / cuts.length) * 0.15);
	}
	return result;
}
