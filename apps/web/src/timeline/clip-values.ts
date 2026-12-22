// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { getKeyframeAtTime, hasKeyframesForPath, resolveAnimationPathValueAtTime, upsertPathKeyframe } from "@/animation";
import { isLeafChannelData } from "@/animation/channel-data";
import { isScalarChannel } from "@/animation/interpolation";
import type { ElementAnimations } from "@/animation/types";
import { coerceParamValue, getParamChannelLayout, type ParamValue, type ParamValues } from "@/params";
import { getElementParam } from "@/params/registry";
import type { TimelineElement } from "@/timeline";
import type { MediaTime } from "@/wasm";

/** What a clip's values can be read from and written to. */
type Clip = Pick<TimelineElement, "type" | "params" | "animations">;

/** A number of the clip at a moment of it: what its keyframes say, else what it is set to. */
export function numberAt(clip: Clip, name: string, localTime: number): number {
	const param = getElementParam({ element: clip as TimelineElement, key: name });
	const usual = param?.type === "number" ? param.default : 0;
	const value = resolveAnimationPathValueAtTime({
		animations: clip.animations,
		propertyPath: name,
		localTime,
		fallbackValue: clip.params[name] ?? usual,
	});
	return typeof value === "number" ? value : usual;
}

/**
 * The change that gives a clip these values at this moment, all at once. A
 * value that moves through keyframes gets one here; any other is simply set.
 */
export function valuesPatch({
	clip,
	values,
	localTime,
	isPlayheadInside,
}: {
	clip: Clip;
	values: Record<string, ParamValue>;
	localTime: MediaTime;
	isPlayheadInside: boolean;
}): Partial<TimelineElement> {
	const params: ParamValues = { ...clip.params };
	let animations = clip.animations;
	for (const [name, wanted] of Object.entries(values)) {
		const param = getElementParam({ element: clip as TimelineElement, key: name });
		if (!param) continue;
		const coerceValue = ({ value }: { value: ParamValue }) => coerceParamValue({ param, value });
		if (isPlayheadInside && hasKeyframesForPath({ animations, propertyPath: name })) {
			animations = upsertPathKeyframe({
				animations,
				propertyPath: name,
				time: localTime,
				value: wanted,
				channelLayout: getParamChannelLayout({ param }),
				coerceValue,
			});
			continue;
		}
		const value = coerceValue({ value: wanted });
		if (value !== null) params[name] = value;
	}
	return { params, animations } as Partial<TimelineElement>;
}

/** Turns a number the other way round, with all of its keyframes: a clip is mirrored for its whole length. */
export function negatedPatch(clip: Clip, name: string): Partial<TimelineElement> {
	const value = clip.params[name];
	const channel = clip.animations?.[name];
	let animations: ElementAnimations | undefined = clip.animations;
	if (isLeafChannelData(channel) && isScalarChannel(channel)) {
		const flip = <T extends { dv: number }>(handle: T | undefined) => handle && { ...handle, dv: -handle.dv };
		animations = {
			...clip.animations,
			[name]: {
				...channel,
				keys: channel.keys.map((key) => ({
					...key,
					value: -key.value,
					leftHandle: flip(key.leftHandle),
					rightHandle: flip(key.rightHandle),
				})),
			},
		};
	}
	return {
		params: { ...clip.params, [name]: -(typeof value === "number" ? value : 1) },
		animations,
	} as Partial<TimelineElement>;
}

/** The keyframes these values have at this moment. */
export function keyframesAt(clip: Clip, names: readonly string[], localTime: MediaTime) {
	return names.flatMap((name) => {
		const keyframe = getKeyframeAtTime({ animations: clip.animations, propertyPath: name, time: localTime });
		return keyframe ? [{ propertyPath: name, keyframeId: keyframe.id }] : [];
	});
}
