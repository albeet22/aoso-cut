// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Beat sync: find a song's beats and make every photo and clip on the main
 * track change exactly on a beat; and the one-tap "beat video" (pick photos,
 * videos and a song, get a finished edit on the beat).
 */
import { toast } from "sonner";
import { encodeWav } from "@/audio-effects/voiceover";
import { analyzeBeats, toMono } from "@/audio-effects/beats";
import { getBeatTimelineTimes } from "@/audio-effects/beat-markers";
import type { EditorCore } from "@/core";
import { resolveAudioBufferForAsset } from "@/media/audio";
import { importFilesToTimeline } from "@/media/quick-import";
import { generateMusic, MUSIC_RATE } from "@/music/generator";
import type { AudioElement, TimelineElement, VideoElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import type { MediaTime } from "@/wasm";

type Beats = NonNullable<AudioElement["beats"]>;

/** Listens to a clip and stores its beats on it. */
export async function findBeats(editor: EditorCore, trackId: string, element: AudioElement | VideoElement): Promise<Beats> {
	const mediaId = "mediaId" in element ? element.mediaId : null;
	const asset = mediaId ? editor.media.getAssets().find((item) => item.id === mediaId) : null;
	if (!asset) throw new Error("Beats can be found for imported music and videos");
	const context = new AudioContext();
	try {
		const buffer = await resolveAudioBufferForAsset({ asset, audioContext: context });
		if (!buffer) throw new Error("This clip has no sound");
		await new Promise((resolve) => setTimeout(resolve, 30));
		const result = analyzeBeats(toMono(buffer), buffer.sampleRate);
		if (result.beats.length < 2) throw new Error("No steady beat found");
		// Fast songs change pictures every other beat, so each stays long enough to see.
		const beats: Beats = { times: result.beats, bpm: result.bpm, step: element.beats?.step ?? (result.bpm > 135 ? 2 : 1) };
		editor.timeline.updateElements({ updates: [{ trackId, elementId: element.id, patch: { beats } }] });
		return beats;
	} finally {
		void context.close().catch(() => {});
	}
}

/** The song to follow: the selected sound, else the first sound on the timeline. */
function pickSong(editor: EditorCore): { trackId: string; element: AudioElement } | null {
	const selected = editor.timeline.getElementsWithTracks({ elements: editor.selection.getSelectedElements() });
	const chosen = selected.find((item) => item.element.type === "audio");
	if (chosen) return { trackId: chosen.track.id, element: chosen.element as AudioElement };
	for (const track of editor.scenes.getActiveScene().tracks.audio) {
		const element = track.elements.find((el) => el.type === "audio") as AudioElement | undefined;
		if (element) return { trackId: track.id, element };
	}
	return null;
}

/** How much of the video's source is left after its in-point, in timeline ticks. */
function videoRoom(editor: EditorCore, element: TimelineElement): number {
	if (element.type !== "video") return Number.POSITIVE_INFINITY;
	const assetSeconds = editor.media.getAssets().find((a) => a.id === element.mediaId)?.duration;
	const source =
		(element.sourceDuration as number | undefined) ??
		(typeof assetSeconds === "number" && assetSeconds > 0 ? assetSeconds * TICKS_PER_SECOND : (element.trimStart as number) + (element.duration as number) + (element.trimEnd as number));
	const rate = element.retime?.curve ? 1 : (element.retime?.rate ?? 1);
	return (source - (element.trimStart as number)) / rate;
}

/**
 * Where each clip goes: one after another from `start`, each ending on the
 * a beat at least 0.35 s later (photos: the next one; videos: the last one
 * they can reach within 4 s). All in ticks.
 */
export function planBeatFit({
	start,
	beats,
	clips,
	minSeconds = 0.35,
}: {
	start: number;
	beats: number[];
	clips: Array<{ room: number }>;
	minSeconds?: number;
}): Array<{ start: number; length: number }> {
	const minLength = minSeconds * TICKS_PER_SECOND;
	const fallback = 1.2 * TICKS_PER_SECOND;
	const maxVideo = 4 * TICKS_PER_SECOND;
	let cursor = start;
	return clips.map(({ room }) => {
		// Photos change on the next beat; a video plays on (up to 4 s) to the last beat it can reach.
		const reachable = beats.filter((b) => b >= cursor + minLength && b - cursor <= Math.min(room, maxVideo));
		const end = (Number.isFinite(room) ? reachable.at(-1) : reachable[0]) ?? cursor + Math.min(room, fallback);
		const length = Math.round(Math.max(Math.min(minLength, room), end - cursor));
		const placed = { start: Math.round(cursor), length };
		cursor += length;
		return placed;
	});
}

/**
 * Re-times the photos and clips on the main track, in order, so each one
 * starts and ends on a beat. Videos are only shortened (never stretched).
 * Returns how many clips were placed.
 */
export async function fitClipsToBeats(
	editor: EditorCore,
	{ minSeconds, trimSong = false }: { minSeconds?: number; trimSong?: boolean } = {},
): Promise<number> {
	const song = pickSong(editor);
	if (!song) throw new Error("Add a song first (Sounds › Import audio, or Music)");
	let element = song.element;
	if (!element.beats?.times.length) {
		await findBeats(editor, song.trackId, element);
		element = (editor.timeline.getElementsWithTracks({ elements: [{ trackId: song.trackId, elementId: element.id }] })[0]?.element ?? element) as AudioElement;
	}
	const beats = getBeatTimelineTimes(element).map((t) => t as number);
	if (beats.length === 0) throw new Error("No beats under the song");
	const main = editor.scenes.getActiveScene().tracks.main;
	const clips = [...main.elements].sort((a, b) => (a.startTime as number) - (b.startTime as number));
	if (clips.length === 0) throw new Error("Add photos or videos first");

	const plan = planBeatFit({
		start: Math.max(0, element.startTime as number),
		beats,
		clips: clips.map((clip) => ({ room: videoRoom(editor, clip) })),
		minSeconds,
	});
	const updates: Array<{ trackId: string; elementId: string; patch: Partial<TimelineElement> }> = clips.map((clip, index) => {
		const { start, length } = plan[index];
		const patch: Partial<TimelineElement> = { startTime: start as MediaTime, duration: length as MediaTime };
		if (clip.type === "video") {
			// Shorten from the end: what is no longer shown becomes trim.
			const rate = clip.retime?.curve ? 1 : (clip.retime?.rate ?? 1);
			const cut = ((clip.duration as number) - length) * rate;
			patch.trimEnd = Math.max(0, Math.round((clip.trimEnd as number) + cut)) as MediaTime;
		}
		return { trackId: main.id, elementId: clip.id, patch };
	});
	// A beat video ends with its last picture: the song stops there too.
	const last = plan.at(-1);
	const songEnd = (element.startTime as number) + (element.duration as number);
	if (trimSong && last && songEnd > last.start + last.length) {
		const length = last.start + last.length - (element.startTime as number);
		const cut = (element.duration as number) - length;
		updates.push({
			trackId: song.trackId,
			elementId: element.id,
			patch: { duration: length as MediaTime, trimEnd: ((element.trimEnd as number) + cut) as MediaTime },
		});
	}
	editor.timeline.updateElements({ updates });
	return clips.length;
}

/** "Beat sync" with messages, for buttons. */
export async function fitClipsToBeatsWithToast(editor: EditorCore, options?: { minSeconds?: number; trimSong?: boolean }): Promise<void> {
	const id = toast.loading("Listening for beats…");
	try {
		const count = await fitClipsToBeats(editor, options);
		toast.success(`${count} clips now change on the beat`, { id });
	} catch (error) {
		toast.error("Couldn't sync to the beat", { id, description: error instanceof Error ? error.message : String(error) });
	}
}

/**
 * The one-tap beat video: imports the picked photos and videos (and the song,
 * if one was picked; otherwise makes an upbeat track), then syncs to the beat.
 */
export async function makeBeatVideo(editor: EditorCore, files: File[]): Promise<void> {
	const visuals = files.filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
	const songs = files.filter((f) => f.type.startsWith("audio/") || /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(f.name));
	if (visuals.length === 0) {
		toast.error("Pick some photos or videos for the beat video");
		return;
	}
	const toImport = [...visuals, ...songs.slice(0, 1)];
	if (songs.length === 0) {
		const seconds = Math.max(8, Math.min(120, visuals.length * 2.5 + 4));
		const channels = generateMusic({ mood: "upbeat", seconds, seed: Math.floor(Math.random() * 1000) + 1 });
		toImport.push(new File([encodeWav(channels, MUSIC_RATE)], "Beat music.wav", { type: "audio/wav" }));
	}
	editor.playback.seek?.({ time: 0 as MediaTime });
	await importFilesToTimeline({ editor, files: toImport, audioAt: 0 as MediaTime });
	// Each picture stays at least 0.75 s; the song ends with the last one.
	await fitClipsToBeatsWithToast(editor, { minSeconds: 0.75, trimSong: true });
}
