// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Applies the mixer (track volume and solo) to the clips' sound. */
import type { SceneTracks, TimelineTrack } from "@/timeline";
import { canTrackHaveAudio } from "./track-capabilities";

function audioTracks(tracks: SceneTracks): TimelineTrack[] {
	return [tracks.main, ...tracks.overlay, ...tracks.audio].filter(canTrackHaveAudio);
}

export function anySolo(tracks: SceneTracks): boolean {
	return audioTracks(tracks).some((t) => (t as { solo?: boolean }).solo);
}

/** The gain a track's clips get from the mixer (0 when silenced by another track's solo). */
export function trackMixGain(track: TimelineTrack, soloActive: boolean): number {
	if (!canTrackHaveAudio(track)) return 1;
	if (soloActive && !track.solo) return 0;
	return Math.max(0, Math.min(2, track.volume ?? 1));
}

/** Copies of the tracks with each clip's `mixGain` set; the same tracks when the mixer is neutral. */
export function withTrackMix(tracks: SceneTracks): SceneTracks {
	const solo = anySolo(tracks);
	const neutral = (t: TimelineTrack) =>
		((t as { volume?: number }).volume ?? 1) === 1 && !((t as { pan?: number }).pan ?? 0);
	if (!solo && audioTracks(tracks).every(neutral)) return tracks;
	const apply = <T extends TimelineTrack>(track: T): T => {
		const gain = trackMixGain(track, solo);
		const pan = canTrackHaveAudio(track) ? clampPan((track as { pan?: number }).pan) : 0;
		if (gain === 1 && pan === 0) return track;
		return {
			...track,
			elements: (track.elements as Array<{ mixGain?: number; mixPan?: number }>).map((e) => ({
				...e,
				...(gain !== 1 ? { mixGain: gain } : {}),
				...(pan !== 0 ? { mixPan: pan } : {}),
			})),
		} as T;
	};
	return { ...tracks, main: apply(tracks.main), overlay: tracks.overlay.map(apply), audio: tracks.audio.map(apply) };
}

export function clampPan(value: number | undefined): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return 0;
	return Math.max(-1, Math.min(1, value));
}

/** The clip's own pan plus its track's, kept within -1 .. 1. */
export function elementPan(element: { pan?: number; mixPan?: number }): number {
	return clampPan((element.pan ?? 0) + (element.mixPan ?? 0));
}

/** Gain of the left (0) or right (1) channel for a pan: the far side fades, the near side stays full. */
export function panChannelGain(pan: number, channel: number): number {
	if (pan === 0) return 1;
	return channel === 0 ? Math.min(1, 1 - pan) : Math.min(1, 1 + pan);
}
