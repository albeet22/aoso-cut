// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Smoother slow motion: when a clip plays slower than it was filmed, each
 * picture would repeat for several frames. Mixing each frame with the next
 * one, in proportion to where the moment falls between them, smooths that.
 */
import type { RetimeConfig } from "@/timeline";
import { getSourceTimeAtClipTime } from "@/retime";
import { TICKS_PER_SECOND } from "@/wasm";
import { ChipMap } from "./chip";

type Source = CanvasImageSource & { width: number; height: number };

interface Surfaces {
	canvases: OffscreenCanvas[];
	flip: number;
}

const surfaces = new ChipMap<object, Surfaces>();

/** Playback speed of the clip around `clipTime` (1 = as filmed). */
export function speedAt(retime: RetimeConfig | undefined, clipTime: number): number {
	if (!retime) return 1;
	const dt = TICKS_PER_SECOND / 60;
	const a = getSourceTimeAtClipTime({ clipTime, retime });
	const b = getSourceTimeAtClipTime({ clipTime: clipTime + dt, retime });
	return (b - a) / dt;
}

/** Blending applies to slowed-down clips unless switched off. */
export function shouldBlend(retime: RetimeConfig | undefined, clipTime: number): boolean {
	if (!retime || retime.smooth === false) return false;
	return speedAt(retime, clipTime) < 0.95;
}

/** 0..1: how far `time` lies from `frameTime` towards `nextTime`. */
export function blendWeight(time: number, frameTime: number, nextTime: number): number {
	const span = nextTime - frameTime;
	if (!(span > 0)) return 0;
	return Math.max(0, Math.min(1, (time - frameTime) / span));
}

/** `frame` with `next` laid over it at `weight` opacity (two canvases taken in turn). */
export function blendFrames(owner: object, frame: Source, next: Source, weight: number): OffscreenCanvas {
	let entry = surfaces.get(owner);
	if (!entry) {
		entry = { canvases: [], flip: 0 };
		surfaces.set(owner, entry);
	}
	entry.flip = 1 - entry.flip;
	let canvas = entry.canvases[entry.flip];
	if (!canvas || canvas.width !== frame.width || canvas.height !== frame.height) {
		canvas = new OffscreenCanvas(frame.width, frame.height);
		entry.canvases[entry.flip] = canvas;
	}
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;
	ctx.globalAlpha = 1;
	ctx.drawImage(frame, 0, 0, frame.width, frame.height);
	ctx.globalAlpha = weight;
	ctx.drawImage(next, 0, 0, frame.width, frame.height);
	ctx.globalAlpha = 1;
	return canvas;
}
