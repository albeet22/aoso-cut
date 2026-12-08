// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Where a clip's detected beats fall on the timeline, and cutting on them. */
import type { AudioElement, TimelineElement, VideoElement } from "@/timeline";
import { getClipTimeAtSourceTime } from "@/retime";
import { TICKS_PER_SECOND, type MediaTime, roundMediaTime } from "@/wasm";

type BeatElement = AudioElement | VideoElement;

export function hasBeats(element: TimelineElement): element is BeatElement {
	return (
		(element.type === "audio" || element.type === "video") &&
		Boolean((element as BeatElement).beats?.times.length)
	);
}

/** Timeline times (ticks) of the clip's visible beats, honouring its step. */
export function getBeatTimelineTimes(element: TimelineElement): MediaTime[] {
	if (!hasBeats(element)) return [];
	const markers = element.beats;
	if (!markers) return [];
	const step = Math.max(1, markers.step ?? 1);
	const trimStart = element.trimStart as number;
	const start = element.startTime as number;
	const end = start + (element.duration as number);
	const times: MediaTime[] = [];
	markers.times.forEach((seconds, index) => {
		if (index % step !== 0) return;
		const sourceTicks = seconds * TICKS_PER_SECOND - trimStart;
		if (sourceTicks < 0) return;
		const time = start + getClipTimeAtSourceTime({ sourceTime: sourceTicks, retime: element.retime });
		if (time > start && time < end) times.push(roundMediaTime({ time }));
	});
	return times;
}
