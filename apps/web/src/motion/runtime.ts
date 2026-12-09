// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { TICKS_PER_SECOND } from "@/wasm";
import type { TransitionFrame } from "@/transitions/definitions";
import { mergeFrames } from "@/transitions/runtime";
import {
	type ClipMotion,
	DEFAULT_LOOP_SPEED,
	DEFAULT_MOTION_DURATION,
	getMotionPreset,
	MAX_MOTION_DURATION,
	MIN_MOTION_DURATION,
} from "./definitions";

export function clampMotionSeconds(seconds: number | undefined): number {
	const value = seconds ?? DEFAULT_MOTION_DURATION;
	if (!Number.isFinite(value)) return DEFAULT_MOTION_DURATION;
	return Math.min(MAX_MOTION_DURATION, Math.max(MIN_MOTION_DURATION, value));
}

let previewPaused = true;

/** The preview calls this when playback starts or stops. */
export function setMotionPreviewPaused(paused: boolean): void {
	previewPaused = paused;
}

export function isMotionPreviewPaused(): boolean {
	return previewPaused;
}

/** A clip's first frame counts as "at the start" within this many seconds. */
const START_HOLD_SECONDS = 1 / 120;

/**
 * The frame modifier for a clip at `clipTime` (ticks since the clip's start).
 * In and Out are shortened to share the clip when it is too short for both.
 */
export function resolveMotionFrame({
	motion,
	clipTime,
	duration,
}: {
	motion: ClipMotion | undefined;
	clipTime: number;
	duration: number;
}): TransitionFrame | null {
	if (!motion) return null;
	const total = duration / TICKS_PER_SECOND;
	const t = clipTime / TICKS_PER_SECOND;
	if (total <= 0) return null;

	let inLen = motion.in ? clampMotionSeconds(motion.in.duration) : 0;
	let outLen = motion.out ? clampMotionSeconds(motion.out.duration) : 0;
	if (inLen + outLen > total) {
		const ratio = total / (inLen + outLen);
		inLen *= ratio;
		outLen *= ratio;
	}

	let frame: TransitionFrame | null = null;
	const add = (next: TransitionFrame) => {
		frame = frame ? mergeFrames(frame, next) : next;
	};

	const loopPreset = getMotionPreset(motion.loop?.type);
	if (loopPreset) {
		add(loopPreset.frame(0, t, motion.loop?.speed ?? DEFAULT_LOOP_SPEED));
	}
	const inPreset = getMotionPreset(motion.in?.type);
	// A just-added text with a pop-in would be invisible on its first frame, so
	// while the preview is paused there it is shown whole. Export never holds.
	const holdStart =
		motion.previewHoldStart && previewPaused && t < START_HOLD_SECONDS;
	if (inPreset && inLen > 0 && t < inLen && !holdStart) {
		add(inPreset.frame(t / inLen, t, 1));
	}
	const outPreset = getMotionPreset(motion.out?.type);
	const outStart = total - outLen;
	if (outPreset && outLen > 0 && t >= outStart) {
		add(outPreset.frame((t - outStart) / outLen, t, 1));
	}
	return frame;
}

export function hasMotion(motion: ClipMotion | undefined): boolean {
	return Boolean(motion && (motion.in || motion.out || motion.loop));
}
