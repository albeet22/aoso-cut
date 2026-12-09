// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** "Sync by audio": moves the selected clips so their sound lines up. */
import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { TracksSnapshotCommand } from "@/commands/timeline";
import type { AudioElement, SceneTracks, TimelineElement, TimelineTrack, VideoElement } from "@/timeline";
import { resolveAudioBufferForAsset } from "@/media/audio";
import { toMono } from "@/audio-effects/beats";
import { TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import { alignEnvelopes, alignedStart, soundEnvelope } from "./align";

type SoundClip = (VideoElement | AudioElement) & { mediaId: string };

const MIN_CONFIDENCE = 0.2;

function allTracks(tracks: SceneTracks): TimelineTrack[] {
	return [...tracks.overlay, tracks.main, ...tracks.audio];
}

export async function syncByAudio(editor: EditorCore): Promise<void> {
	const tracks = editor.scenes.getActiveScene().tracks;
	const selected = new Set(editor.selection.getSelectedElements().map((s) => s.elementId));
	const clips: Array<{ trackId: string; element: SoundClip }> = [];
	for (const track of allTracks(tracks)) {
		for (const element of track.elements as TimelineElement[]) {
			if (!selected.has(element.id)) continue;
			if ((element.type === "video" || element.type === "audio") && "mediaId" in element && element.mediaId) {
				clips.push({ trackId: track.id, element: element as SoundClip });
			}
		}
	}
	if (clips.length < 2) {
		toast.info("Select two or more clips with sound", {
			description: "For example two camera angles, or a video and its separate microphone recording.",
		});
		return;
	}
	// The reference stays put: the main-track clip, or the earliest one.
	clips.sort((a, b) => {
		const am = a.trackId === tracks.main.id ? 0 : 1;
		const bm = b.trackId === tracks.main.id ? 0 : 1;
		return am - bm || a.element.startTime - b.element.startTime;
	});
	const reference = clips[0];
	const toastId = toast.loading("Listening to the clips…");
	const context = new AudioContext();
	try {
		const envelopeOf = async (element: SoundClip) => {
			const asset = editor.media.getAssets().find((a) => a.id === element.mediaId);
			if (!asset) return null;
			const buffer = await resolveAudioBufferForAsset({ asset, audioContext: context });
			if (!buffer) return null;
			await new Promise((resolve) => setTimeout(resolve, 0));
			return soundEnvelope(toMono(buffer), buffer.sampleRate);
		};
		const refEnvelope = await envelopeOf(reference.element);
		if (!refEnvelope) throw new Error(`${reference.element.name} has no sound`);

		const moves = new Map<string, Partial<TimelineElement>>();
		const failed: string[] = [];
		for (const clip of clips.slice(1)) {
			const envelope = await envelopeOf(clip.element);
			if (!envelope) {
				failed.push(clip.element.name);
				continue;
			}
			const { offset, confidence } = alignEnvelopes(refEnvelope, envelope);
			if (confidence < MIN_CONFIDENCE) {
				failed.push(clip.element.name);
				continue;
			}
			let start = alignedStart({
				aStart: reference.element.startTime / TICKS_PER_SECOND,
				aTrim: reference.element.trimStart / TICKS_PER_SECOND,
				bTrim: clip.element.trimStart / TICKS_PER_SECOND,
				offset,
			});
			let trimStart = clip.element.trimStart / TICKS_PER_SECOND;
			let duration = clip.element.duration / TICKS_PER_SECOND;
			if (start < 0) {
				// It would start before 0: cut its beginning instead.
				trimStart -= start;
				duration += start;
				start = 0;
			}
			if (duration <= 0.05) {
				failed.push(clip.element.name);
				continue;
			}
			moves.set(clip.element.id, {
				startTime: Math.round(start * TICKS_PER_SECOND) as MediaTime,
				trimStart: Math.round(trimStart * TICKS_PER_SECOND) as MediaTime,
				duration: Math.round(duration * TICKS_PER_SECOND) as MediaTime,
			});
		}

		// Clips that would now overlap another clip on their track stay where they are.
		const blocked: string[] = [];
		const move = <T extends TimelineTrack>(track: T): T => {
			const elements = track.elements as TimelineElement[];
			const next = elements.map((e) => (moves.has(e.id) ? ({ ...e, ...moves.get(e.id) } as TimelineElement) : e));
			for (const e of next) {
				if (!moves.has(e.id)) continue;
				const clash = next.some(
					(o) => o.id !== e.id && o.startTime < e.startTime + e.duration && o.startTime + o.duration > e.startTime,
				);
				if (clash) {
					blocked.push(e.name);
					moves.delete(e.id);
					return move(track);
				}
			}
			return { ...track, elements: next.sort((x, y) => x.startTime - y.startTime) } as T;
		};
		const after: SceneTracks = {
			overlay: tracks.overlay.map(move),
			main: move(tracks.main),
			audio: tracks.audio.map(move),
		};
		if (moves.size > 0) {
			editor.command.execute({ command: new TracksSnapshotCommand({ before: tracks, after }) });
		}
		const notes = [
			failed.length ? `No matching sound: ${failed.join(", ")}` : "",
			blocked.length ? `Put on its own track first: ${blocked.join(", ")}` : "",
		]
			.filter(Boolean)
			.join(" · ");
		if (moves.size > 0) toast.success(`Synced ${moves.size} of ${clips.length - 1} clips`, { id: toastId, description: notes || undefined });
		else toast.error("Couldn't sync the clips", { id: toastId, description: notes || undefined });
	} catch (error) {
		toast.error("Couldn't sync the clips", {
			id: toastId,
			description: error instanceof Error ? error.message : undefined,
		});
	} finally {
		void context.close().catch(() => {});
	}
}
