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
	if (!solo && audioTracks(tracks).every((t) => ((t as { volume?: number }).volume ?? 1) === 1)) return tracks;
	const apply = <T extends TimelineTrack>(track: T): T => {
		const gain = trackMixGain(track, solo);
		if (gain === 1) return track;
		return { ...track, elements: (track.elements as Array<{ mixGain?: number }>).map((e) => ({ ...e, mixGain: gain })) } as T;
	};
	return { ...tracks, main: apply(tracks.main), overlay: tracks.overlay.map(apply), audio: tracks.audio.map(apply) };
}
