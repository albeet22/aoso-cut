// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Ready-made camera moves: what the camera does from the start of its clip to the end. */
import type { ElementAnimations, ScalarAnimationKey } from "@/animation/types";
import type { ParamValues } from "@/params";
import { generateUUID } from "@/utils/id";
import { type MediaTime, roundMediaTime } from "@/wasm";
import { focalLength, type FrameSize } from "./matrix";

/** How a value gets from one keyframe to the next, as a curve's two handles. */
type Ease = readonly [number, number, number, number];
const SOFT: Ease = [0.45, 0, 0.55, 1];
const LINEAR: Ease = [1 / 3, 1 / 3, 2 / 3, 2 / 3];
const LAND: Ease = [0.16, 1, 0.3, 1];
const RUSH: Ease = [0.7, 0, 0.84, 0];

type Name = "x" | "y" | "dolly" | "zoom" | "roll" | "turnX" | "turnY" | "focus" | "blur" | "shake";

export type MoveGroup = "Glide" | "Circle" | "Energy" | "Focus";
export const MOVE_GROUPS = (["Glide", "Circle", "Energy", "Focus"] as const).map((group) => ({ key: group, title: group }));

export interface CameraMove {
	id: string;
	name: string;
	group: MoveGroup;
	keywords: string[];
	/** The same all along. Sideways and down in frames, depths in how far away the viewer stands. */
	still?: Partial<Record<Name, number>>;
	/** [part of the clip, value] for each keyframe. */
	keys?: Partial<Record<Name, ReadonlyArray<readonly [number, number]>>>;
	ease?: Ease;
}

const move = (group: MoveGroup, id: string, name: string, keywords: string, rest: Omit<CameraMove, "id" | "name" | "group" | "keywords">): CameraMove => ({
	id,
	name,
	group,
	keywords: keywords.split(" "),
	...rest,
});

const fromTo = (from: number, to: number) => [[0, from], [1, to]] as const;
const pulses = (count: number, low: number, high: number) =>
	Array.from({ length: count }, (_, i) => [[i / count, high], [(i + 0.85) / count, low]] as const).flat();

export const CAMERA_MOVES: CameraMove[] = [
	move("Glide", "still", "Still camera", "plain empty custom", {}),
	move("Glide", "push-in", "Push in", "closer dolly", { keys: { dolly: fromTo(0, 0.28) } }),
	move("Glide", "pull-back", "Pull back", "away dolly", { keys: { dolly: fromTo(0.28, 0) } }),
	move("Glide", "slow-push", "Slow push", "calm cinematic", { keys: { dolly: fromTo(0, 0.12) }, ease: LINEAR }),
	move("Glide", "to-right", "Glide right", "pan truck side", { still: { dolly: 0.12 }, keys: { x: fromTo(-0.1, 0.1) } }),
	move("Glide", "to-left", "Glide left", "pan truck side", { still: { dolly: 0.12 }, keys: { x: fromTo(0.1, -0.1) } }),
	move("Glide", "rise", "Rise", "up crane lift", { still: { dolly: 0.12 }, keys: { y: fromTo(0.1, -0.1), turnX: fromTo(-10, 6) } }),
	move("Glide", "sink", "Come down", "down crane land", { still: { dolly: 0.12 }, keys: { y: fromTo(-0.1, 0.1), turnX: fromTo(12, -4) } }),
	move("Glide", "drift", "Drift", "float calm slow", {
		keys: { x: [[0, -0.03], [0.5, 0.03], [1, -0.01]], y: [[0, 0.02], [0.5, -0.01], [1, 0.02]], turnY: [[0, -6], [0.5, 5], [1, -2]], dolly: fromTo(0.04, 0.12) },
	}),
	move("Circle", "circle-right", "Circle right", "orbit around 3d", { still: { dolly: 0.06 }, keys: { turnY: fromTo(-24, 24) } }),
	move("Circle", "circle-left", "Circle left", "orbit around 3d", { still: { dolly: 0.06 }, keys: { turnY: fromTo(24, -24) } }),
	move("Circle", "over-the-top", "Over the top", "orbit above 3d", { still: { dolly: 0.06 }, keys: { turnX: fromTo(26, -16) } }),
	move("Circle", "swing-in", "Swing in", "door open enter 3d", { keys: { turnY: fromTo(62, 0), dolly: fromTo(-0.35, 0) }, ease: LAND }),
	move("Circle", "spiral", "Spiral in", "spin orbit 3d", { keys: { turnY: fromTo(-30, 0), turnX: fromTo(18, 0), roll: fromTo(-14, 0), dolly: fromTo(-0.2, 0.14) } }),
	move("Circle", "tilt-over", "Lean over", "dutch roll", { still: { dolly: 0.12 }, keys: { roll: fromTo(-7, 7) } }),
	move("Circle", "full-turn", "Full turn", "spin roll 360", { keys: { roll: fromTo(0, 360) } }),
	move("Energy", "hand", "Hand held", "shake documentary walk", { still: { shake: 0.45, dolly: 0.05 } }),
	move("Energy", "rough", "Running", "shake strong action", { still: { shake: 1, dolly: 0.09 } }),
	move("Energy", "crash", "Crash zoom", "fast punch whip", { keys: { zoom: [[0, 1], [0.45, 1.04], [0.62, 1.9], [1, 2]] }, ease: RUSH }),
	move("Energy", "fly-in", "Fly in", "fast enter arrive", { keys: { dolly: fromTo(-1.6, 0), roll: fromTo(18, 0) }, ease: LAND }),
	move("Energy", "beat", "Beat zoom", "pulse music punch", { keys: { zoom: pulses(4, 1, 1.18) }, ease: LAND }),
	move("Energy", "pendulum", "Pendulum", "swing rock", {
		still: { dolly: 0.1 },
		keys: { roll: [[0, -5], [0.25, 5], [0.5, -5], [0.75, 5], [1, -5]], x: [[0, 0.03], [0.25, -0.03], [0.5, 0.03], [0.75, -0.03], [1, 0.03]] },
	}),
	move("Focus", "into-focus", "Into focus", "blur sharp rack", { still: { blur: 0.7 }, keys: { focus: fromTo(1.1, 0) } }),
	move("Focus", "out-of-focus", "Out of focus", "blur soft rack", { still: { blur: 0.7 }, keys: { focus: fromTo(0, 1.1) } }),
	move("Focus", "soft-back", "Soft background", "blur bokeh depth portrait", { still: { blur: 0.8, dolly: 0.04 } }),
	move("Focus", "push-focus", "Push and focus", "blur dolly rack", { still: { blur: 0.6 }, keys: { dolly: fromTo(-0.15, 0.15), focus: fromTo(0.7, 0) } }),
];

/** In what the camera's own settings are measured. */
function measure(name: Name, value: number, frame: FrameSize): number {
	if (name === "x") return value * frame.width;
	if (name === "y") return value * frame.height;
	return name === "dolly" || name === "focus" ? value * focalLength(frame) : value;
}

/** The settings and keyframes of a camera clip that makes this move. */
export function cameraMove({
	move: { still, keys, ease = SOFT },
	duration,
	frame,
}: {
	move: CameraMove;
	duration: number;
	frame: FrameSize;
}): { params: ParamValues; animations?: ElementAnimations } {
	const params: ParamValues = {};
	for (const [name, value] of Object.entries(still ?? {})) params[`camera.${name}`] = measure(name as Name, value, frame);
	const animations: ElementAnimations = {};
	for (const [name, list] of Object.entries(keys ?? {})) {
		const points = list.map(([part, value]) => ({ time: part * duration, value: measure(name as Name, value, frame) }));
		params[`camera.${name}`] = points[0].value;
		animations[`camera.${name}`] = {
			keys: points.map((point, i): ScalarAnimationKey => {
				const next = points[i + 1];
				const last = points[i - 1];
				return {
					id: generateUUID(),
					time: roundMediaTime({ time: point.time }),
					value: point.value,
					segmentToNext: "bezier",
					tangentMode: "broken",
					...(next && { rightHandle: handle(ease[0] * (next.time - point.time), ease[1] * (next.value - point.value)) }),
					...(last && { leftHandle: handle((ease[2] - 1) * (point.time - last.time), (ease[3] - 1) * (point.value - last.value)) }),
				};
			}),
		};
	}
	return Object.keys(animations).length > 0 ? { params, animations } : { params };
}

function handle(dt: number, dv: number): { dt: MediaTime; dv: number } {
	return { dt: roundMediaTime({ time: dt }), dv };
}
