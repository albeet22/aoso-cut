// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * How large a video or picture has to be read for an export. A 4K video shown
 * at Full HD size is decoded at that size: a quarter of the memory and copying,
 * and smoother edges than a 4K picture squeezed in one step.
 */
import type { ChannelData } from "@/animation/types";
import { type ClipCrop, croppedSize } from "@/crop/crop";
import type { TimelineElement } from "@/timeline";

type Size = { width: number; height: number };

/** Longest side graphics chips of phones are sure to take. */
export const MAX_SOURCE_SIDE = 4096;
/** Room for animations and transitions that come closer. */
const HEADROOM = 1.2;
/** A camera can come closer still. */
const CAMERA_HEADROOM = 1.6;
/** Sizes go in steps, so clips of one file can share what is loaded. */
const STEP = 64;

/** The furthest from zero a value gets over a clip's keyframes. */
function furthest(data: ChannelData | undefined): number {
	if (!data) return 0;
	if ("keys" in data && Array.isArray(data.keys)) {
		return data.keys.reduce((most, key) => Math.max(most, typeof key.value === "number" ? Math.abs(key.value) : 0), 0);
	}
	return Object.values(data).reduce((most: number, channel) => Math.max(most, furthest(channel as ChannelData | undefined)), 0);
}

export function sourceSideFor({
	element,
	source,
	canvas,
	output,
	hasCamera,
}: {
	element: Pick<TimelineElement, "params" | "animations"> & { crop?: ClipCrop };
	source: Size;
	canvas: Size;
	output: Size;
	hasCamera: boolean;
}): number {
	const longest = Math.max(source.width, source.height);
	const shown = croppedSize(source, element.crop);
	const contain = Math.min(canvas.width / shown.width, canvas.height / shown.height);
	const scale = ["transform.scaleX", "transform.scaleY"].reduce((most, path) => {
		const own = element.params[path];
		return Math.max(most, typeof own === "number" ? Math.abs(own) : 1, furthest(element.animations?.[path]));
	}, 0);
	const bigger = output.width / canvas.width;
	const wanted = longest * contain * scale * bigger * (hasCamera ? CAMERA_HEADROOM : HEADROOM);
	return Math.min(longest, MAX_SOURCE_SIDE, Math.max(STEP * 4, Math.ceil(wanted / STEP) * STEP));
}
