// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Puts made speech on the timeline, with captions if asked. */
import { encodeWav } from "@/audio-effects/voiceover";
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import { applyCaptionStyle, captionsOnTrack, useCaptionStyle } from "@/subtitles/caption-style";
import { insertCaptionChunksAsTextTrack } from "@/subtitles/insert";
import type { SubtitleCue } from "@/subtitles/types";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { type MediaTime, mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";
import type { Speech } from "./speak";

/** A short file name from the first words, e.g. "Voice - Welcome to AOSO.wav". */
export function speechFileName(text: string, taken: string[]): string {
	const words = text
		.replace(/[\\/:*?"<>|#%&{}$!'`@+=]/g, " ")
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 4)
		.join(" ")
		.slice(0, 32)
		.replace(/[\s.,،؟?!:;…-]+$/u, "")
		.trim();
	const base = words ? `Voice - ${words}` : "Voice";
	let name = `${base}.wav`;
	for (let n = 2; taken.includes(name); n++) name = `${base} ${n}.wav`;
	return name;
}

/** Captions that follow the speech, one per sentence (long ones split in two). */
export function speechCaptions(speech: Speech, start: number): SubtitleCue[] {
	const out: SubtitleCue[] = [];
	for (const s of speech.sentences) {
		const words = s.text.split(/\s+/).filter(Boolean);
		const length = s.end - s.start;
		if (words.length > 12) {
			// Two halves, timed by their share of the letters.
			const half = Math.ceil(words.length / 2);
			const first = words.slice(0, half).join(" ");
			const second = words.slice(half).join(" ");
			const share = first.length / Math.max(1, first.length + second.length);
			out.push({ text: first, startTime: start + s.start, duration: length * share });
			out.push({ text: second, startTime: start + s.start + length * share, duration: length * (1 - share) });
		} else {
			out.push({ text: s.text, startTime: start + s.start, duration: length });
		}
	}
	return out.map((cue) => ({ ...cue, style: { placement: { verticalAlign: "bottom", marginVerticalRatio: 0.12 } } }));
}

export async function placeSpeech({
	editor,
	speech,
	text,
	startTime,
	captions,
}: {
	editor: EditorCore;
	speech: Speech;
	text: string;
	startTime: MediaTime;
	captions: boolean;
}): Promise<string> {
	const name = speechFileName(text, editor.media.getAssets().map((a) => a.name));
	const file = new File([encodeWav([speech.audio], speech.sampleRate)], name, { type: "audio/wav" });
	const [processed] = await processMediaAssets({ files: [file] });
	if (!processed) throw new Error("Could not read the speech");
	const asset = await editor.media.addMediaAsset({
		projectId: editor.project.getActive().metadata.id,
		asset: { ...processed, duration: processed.duration ?? speech.seconds },
	});
	if (!asset) throw new Error("Could not save the speech");
	editor.timeline.insertElement({
		element: buildElementFromMedia({
			mediaId: asset.id,
			mediaType: "audio",
			name: asset.name,
			duration: mediaTimeFromSeconds({ seconds: speech.seconds }),
			startTime,
		}),
		placement: { mode: "auto", trackType: "audio" },
	});
	if (captions) {
		const trackId = insertCaptionChunksAsTextTrack({ editor, captions: speechCaptions(speech, mediaTimeToSeconds({ time: startTime })) });
		if (trackId) await applyCaptionStyle(editor, captionsOnTrack(editor, trackId), useCaptionStyle.getState().style);
	}
	return asset.name.replace(/\.wav$/, "");
}
