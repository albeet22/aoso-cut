// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { TimelineElement, VisualElement } from "@/timeline";
import { focalLength, type FrameSize } from "./matrix";

/** How far apart two layers are put, in how far away the viewer stands. */
const STEP = 0.16;

/** A depth for each of so many layers, the lowest at the back. */
export function depthsFor(count: number, frame: FrameSize): number[] {
	return Array.from({ length: count }, (_, i) => Math.round(((count - 1) / 2 - i) * STEP * focalLength(frame)));
}

/** Puts a layer at a depth. It grows as much as it moves away, so it looks the same until the camera moves. */
export function depthPatch(element: VisualElement, depth: number, frame: FrameSize): Partial<TimelineElement> {
	const far = focalLength(frame);
	const was = Number(element.params["transform.depth"] ?? 0);
	const grow = (1 + depth / far) / (1 + was / far);
	const times = (name: string, usual: number) => Number(element.params[name] ?? usual) * grow;
	return {
		params: {
			...element.params,
			"transform.depth": depth,
			"transform.scaleX": times("transform.scaleX", 1),
			"transform.scaleY": times("transform.scaleY", 1),
			"transform.positionX": times("transform.positionX", 0),
			"transform.positionY": times("transform.positionY", 0),
		},
	} as Partial<TimelineElement>;
}
