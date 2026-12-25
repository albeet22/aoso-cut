// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { Transform } from "@/rendering";
import type { TransitionFrame } from "./definitions";

/** A clip's transform with what a transition or animation adds to it at this moment. */
export function withFrame({
	transform,
	frame,
	width,
	height,
}: {
	transform: Transform;
	frame: TransitionFrame | null;
	width: number;
	height: number;
}): Transform {
	if (!frame) return transform;
	const scale = frame.scale ?? 1;
	return {
		...transform,
		position: {
			x: transform.position.x + (frame.dx ?? 0) * width,
			y: transform.position.y + (frame.dy ?? 0) * height,
		},
		scaleX: transform.scaleX * scale * (frame.scaleX ?? 1),
		scaleY: transform.scaleY * scale * (frame.scaleY ?? 1),
		rotate: transform.rotate + (frame.rotate ?? 0),
	};
}
