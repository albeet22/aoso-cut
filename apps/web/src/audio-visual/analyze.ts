// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Mixes the timeline's sound and analyses it for sound-reactive graphics. */
import { AUDIO_REACTIVE_IDS } from "@/graphics/definitions/audio-reactive";
import { createTimelineAudioBuffer } from "@/media/audio";
import type { MediaAsset } from "@/media/types";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { analyzeSpectrum } from "./spectrum";
import { setSpectrum, spectrumKey } from "./spectrum-store";

const RATE = 24000;

function allElements(tracks: SceneTracks): TimelineElement[] {
	const lists: Array<{ elements: unknown[] }> = [tracks.main, ...tracks.overlay, ...(tracks.audio ?? [])];
	return lists.flatMap((track) => track.elements as TimelineElement[]);
}

export function hasSoundReactiveGraphics(tracks: SceneTracks): boolean {
	return allElements(tracks).some(
		(element) => element.type === "graphic" && AUDIO_REACTIVE_IDS.has((element as { definitionId: string }).definitionId),
	);
}

/** Changes only when something that makes sound changes. */
export function soundKey(tracks: SceneTracks, duration: number): string {
	const parts = allElements(tracks)
		.filter((e) => e.type === "audio" || e.type === "video")
		.map((e) => {
			const { id, startTime, duration: d, trimStart, trimEnd } = e;
			const extra = e as unknown as { mediaId?: string; params?: Record<string, unknown>; retime?: unknown; muted?: boolean };
			return [id, extra.mediaId, startTime, d, trimStart, trimEnd, extra.muted, extra.retime, extra.params?.volume, extra.params?.muted];
		});
	return JSON.stringify([duration, parts]);
}

let running: Promise<boolean> | null = null;
let queued: (() => Promise<boolean>) | null = null;

/** Analyses the mix if it changed. Resolves true when new data was stored. */
export function refreshSoundAnalysis({
	tracks,
	mediaAssets,
	duration,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	duration: number;
}): Promise<boolean> {
	const key = soundKey(tracks, duration);
	if (key === spectrumKey()) return Promise.resolve(false);
	const job = async () => {
		if (key === spectrumKey()) return false;
		const buffer = await createTimelineAudioBuffer({ tracks, mediaAssets, duration, sampleRate: RATE });
		if (!buffer) {
			setSpectrum(key, null);
			return true;
		}
		const mono = new Float32Array(buffer.length);
		for (let c = 0; c < buffer.numberOfChannels; c++) {
			const data = buffer.getChannelData(c);
			for (let i = 0; i < data.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
		}
		setSpectrum(key, analyzeSpectrum(mono, buffer.sampleRate));
		return true;
	};
	if (running) {
		// Keep only the latest request waiting.
		return new Promise((resolve) => {
			queued = () => job().then((r) => (resolve(r), r));
		});
	}
	const start = (fn: () => Promise<boolean>): Promise<boolean> => {
		running = fn().finally(() => {
			running = null;
			const next = queued;
			queued = null;
			if (next) void start(next);
		});
		return running;
	};
	return start(job);
}
