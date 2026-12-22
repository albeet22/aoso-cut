// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Writes out the speech of the clips on the timeline (on this device). */
import type { CaptionDevice, CaptionLanguage, CaptionModelId } from "@/auto-captions/models";
import { type CaptionProgress, SPEECH_RATE, toMonoSamples, transcribeSamples } from "@/auto-captions/transcribe";
import type { EditorCore } from "@/core";
import { decodeAudioRange } from "@/media/decode-range";
import { normaliseRanges } from "@/smart-cut/ranges";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { doesElementHaveEnabledAudio } from "@/timeline/audio-separation";
import { useTranscripts } from "./store";
import { clipSourceRange, mergeHeard, missingRanges, type SpeechClip, speechMediaId, type Transcripts } from "./transcript";

/** Music on the sound tracks isn't listened to unless the clip is selected. */
export function clipsToHear(editor: EditorCore, tracks: SceneTracks): SpeechClip[] {
	const assets = new Map(editor.media.getAssets().map((asset) => [asset.id, asset]));
	const canSpeak = (element: TimelineElement): element is SpeechClip => {
		const mediaId = speechMediaId(element);
		const asset = mediaId ? assets.get(mediaId) : undefined;
		if (!asset || asset.hasAudio === false) return false;
		return (element.type === "video" || element.type === "audio") && doesElementHaveEnabledAudio({ element, mediaAsset: asset });
	};
	const selected = editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.map(({ element }) => element)
		.filter(canSpeak);
	if (selected.length > 0) return selected;
	const main = (tracks.main.elements as TimelineElement[]).filter(canSpeak);
	if (main.length > 0) return main;
	return [...tracks.overlay, ...tracks.audio].flatMap((track) => track.elements as TimelineElement[]).filter(canSpeak);
}

/** Parts of files (seconds) that still have to be listened to for these clips. */
export function partsToHear(clips: SpeechClip[], transcripts: Transcripts): Array<{ mediaId: string; range: [number, number] }> {
	const wanted = new Map<string, Array<[number, number]>>();
	for (const clip of clips) {
		const mediaId = speechMediaId(clip);
		if (mediaId) wanted.set(mediaId, [...(wanted.get(mediaId) ?? []), clipSourceRange(clip)]);
	}
	return [...wanted].flatMap(([mediaId, ranges]) => {
		// Neighbouring cuts of one recording are heard in one go: words need their sentence.
		const joined = normaliseRanges(
			ranges.map(([a, b]) => [Math.max(0, a - 1), b + 1]),
			0,
			Number.MAX_SAFE_INTEGER,
			0.01,
		);
		return joined
			.flatMap((range) => missingRanges(range, transcripts[mediaId]?.heard ?? []))
			.filter(([a, b]) => b - a > 1.5 || !transcripts[mediaId])
			.map((range) => ({ mediaId, range }));
	});
}

export async function writeOutSpeech({
	editor,
	model,
	language,
	device,
	again = false,
	onProgress,
}: {
	editor: EditorCore;
	model: CaptionModelId;
	language: CaptionLanguage;
	device: CaptionDevice;
	/** Listen again to what is already known (another language or model). */
	again?: boolean;
	onProgress: (progress: CaptionProgress) => void;
}): Promise<void> {
	const clips = clipsToHear(editor, editor.scenes.getActiveScene().tracks);
	if (clips.length === 0) throw new Error("There is no clip with speech on the timeline");
	const { transcripts, save } = useTranscripts.getState();
	const parts = partsToHear(clips, again ? {} : transcripts);
	for (const { mediaId, range } of parts) {
		const asset = editor.media.getAssets().find((a) => a.id === mediaId);
		if (!asset) continue;
		onProgress({ step: "preparing" });
		const buffer = await decodeAudioRange({ file: asset.file, from: range[0], to: range[1], sampleRate: SPEECH_RATE });
		const known = useTranscripts.getState().transcripts[mediaId];
		if (!buffer) {
			save(mediaId, mergeHeard(known, range, []));
			continue;
		}
		let words: Awaited<ReturnType<typeof transcribeSamples>> = [];
		try {
			words = await transcribeSamples({ audio: toMonoSamples(buffer), model, language, device, onProgress });
		} catch (error) {
			// Silence in one part is no reason to stop.
			if (!(error instanceof Error && /No speech was heard/.test(error.message))) throw error;
		}
		save(
			mediaId,
			mergeHeard(
				known,
				range,
				words
					.filter((word) => word.text.trim())
					.map((word) => ({ text: word.text.trim(), start: word.start + range[0], end: word.end + range[0] })),
			),
		);
	}
}
