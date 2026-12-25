// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { resolveAnimationPathValueAtTime } from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import type { ParamDefinition, ParamValues } from "@/params";
import { TICKS_PER_SECOND } from "@/wasm";
import { type CameraPose, focalLength, type FrameSize, NEAREST } from "./matrix";

/** The effect clip that is a camera: it looks at everything on the tracks below it. */
export const CAMERA = "camera";

const TURN = { type: "number", default: 0, min: -360, max: 360, step: 1 } as const;
const PLACE = { type: "number", default: 0, min: -100_000, max: 100_000, step: 1 } as const;

export const CAMERA_PARAMS: ParamDefinition[] = [
	{ key: "camera.zoom", label: "Zoom", type: "number", default: 1, min: 0.1, max: 20, step: 0.01, look: { times: 100, unit: "%", slider: [0.25, 5], ratio: true } },
	{ key: "camera.dolly", label: "Move in", ...PLACE, look: { slider: [-1500, 2500] } },
	{ key: "camera.x", label: "Move sideways", ...PLACE, look: { slider: [-1000, 1000] } },
	{ key: "camera.y", label: "Move down", ...PLACE, look: { slider: [-1000, 1000] } },
	{ key: "camera.turnY", label: "Circle sideways", ...TURN, look: { unit: "°", slider: [-75, 75] } },
	{ key: "camera.turnX", label: "Circle up or down", ...TURN, look: { unit: "°", slider: [-75, 75] } },
	{ key: "camera.roll", label: "Tilt", ...TURN, look: { unit: "°", slider: [-180, 180] } },
	{ key: "camera.shake", label: "Hand shake", type: "number", default: 0, min: 0, max: 1, step: 0.01, look: { times: 100, unit: "%" } },
	{ key: "camera.blur", label: "Background blur", type: "number", default: 0, min: 0, max: 1, step: 0.01, look: { times: 100, unit: "%" } },
	{ key: "camera.focus", label: "Focus depth", ...PLACE, look: { slider: [-1500, 3000] } },
	{ key: "camera.fill", label: "Fill empty edges", type: "boolean", default: true, keyframable: false },
];

export interface CameraClip {
	startTime: number;
	duration: number;
	params: ParamValues;
	animations?: ElementAnimations;
}

/** Slow and quick waves that never line up, so it looks like a hand and not a machine. */
function wander(seconds: number, seed: number): number {
	const wave = (speed: number, shift: number) => Math.sin(seconds * speed * 2 * Math.PI + seed * shift);
	return 0.5 * wave(0.43, 12.9) + 0.3 * wave(0.97, 78.2) + 0.2 * wave(2.11, 37.7);
}

export function isCameraOn(camera: CameraClip, time: number): boolean {
	return time >= camera.startTime && time < camera.startTime + camera.duration;
}

/** Whether a picture that fills the frame goes on around its edges for the camera in use. */
export function isFilling(rig: { cameras?: CameraClip[] } | undefined, time: number): boolean {
	const camera = rig?.cameras?.find((candidate) => isCameraOn(candidate, time));
	return camera !== undefined && camera.params["camera.fill"] !== false;
}

export function cameraPoseAt(camera: CameraClip, time: number, frame: FrameSize): CameraPose {
	const localTime = Math.min(camera.duration, Math.max(0, time - camera.startTime));
	const at = (name: string): number => {
		const key = `camera.${name}`;
		const usual = key === "camera.zoom" ? 1 : 0;
		const set = camera.params[key];
		return resolveAnimationPathValueAtTime({
			animations: camera.animations,
			propertyPath: key,
			localTime,
			fallbackValue: typeof set === "number" ? set : usual,
		});
	};
	const shake = at("shake");
	const hand = (seed: number) => (shake > 0 ? shake * wander(localTime / TICKS_PER_SECOND, seed) : 0);
	const long = Math.max(frame.width, frame.height);
	return {
		x: at("x") + hand(1) * long * 0.02,
		y: at("y") + hand(2) * long * 0.02,
		dolly: at("dolly"),
		zoom: Math.max(0.01, at("zoom")),
		roll: at("roll") + hand(3) * 1.6,
		turnX: at("turnX") + hand(4) * 1.4,
		turnY: at("turnY") + hand(5) * 1.4,
		focus: at("focus"),
		blur: Math.max(0, at("blur")),
	};
}

/** For the engine: the distance that is sharp, and how quickly the rest goes soft. */
export function lensOf(pose: CameraPose, frame: FrameSize): { sharp: number; blur: number } | undefined {
	if (pose.blur < 0.001) return undefined;
	const away = Math.max(NEAREST, 1 + (pose.focus - pose.dolly) / focalLength(frame));
	return { sharp: 1 / away, blur: pose.blur * Math.max(frame.width, frame.height) * 0.2 };
}
