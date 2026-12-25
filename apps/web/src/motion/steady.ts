// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { focalLength } from "@/stage/matrix";
import { getMotionPreset } from "./definitions";

const known = new Map<string, number>();

/**
 * How much larger a clip that fills the frame has to be so that a looping
 * animation (a shake, a float, a bounce) never uncovers the frame's edges.
 */
export function steadyScale({ type, speed = 1, width, height }: { type: string | undefined; speed?: number; width: number; height: number }): number {
	const preset = getMotionPreset(type);
	if (!preset || preset.kind !== "loop") return 1;
	const key = `${type}:${speed}:${(width / height).toFixed(2)}`;
	const before = known.get(key);
	if (before !== undefined) return before;
	let needed = 1;
	for (let i = 0; i <= 240; i++) {
		const frame = preset.frame(0, i / 40, speed);
		const scale = frame.scale ?? 1;
		const sx = scale * (frame.scaleX ?? 1);
		const sy = scale * (frame.scaleY ?? 1);
		const angle = (Math.abs(frame.rotate ?? 0) * Math.PI) / 180;
		// The turned frame's corners must still lie inside the picture.
		const across = (width * Math.cos(angle) + height * Math.sin(angle)) / width + Math.abs(frame.dx ?? 0) * 2;
		const down = (height * Math.cos(angle) + width * Math.sin(angle)) / height + Math.abs(frame.dy ?? 0) * 2;
		if (frame.turnX || frame.turnY || frame.away) {
			// The edge that turns away comes nearer the middle and looks smaller.
			const short = (degrees: number, half: number) => {
				const turn = (Math.abs(degrees) * Math.PI) / 180;
				return (1 + (half * Math.sin(turn)) / focalLength({ width, height })) / Math.max(0.01, Math.cos(turn));
			};
			const back = 1 + (Math.max(0, frame.away ?? 0) * width) / focalLength({ width, height });
			needed = Math.max(needed, back * short(frame.turnY ?? 0, width / 2) * short(frame.turnX ?? 0, height / 2));
		}
		if (sx > 0.01 && sy > 0.01) needed = Math.max(needed, across / sx, down / sy);
	}
	// A loop that is meant to leave the frame is left alone.
	const result = needed > 1.35 ? 1 : Math.ceil(needed * 200) / 200;
	known.set(key, result);
	return result;
}
