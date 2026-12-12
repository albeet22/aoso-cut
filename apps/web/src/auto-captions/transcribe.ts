// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Automatic captions: mixes the sound to 16 kHz, has the speech model listen
 * to it on this device, and returns the spoken words with their times.
 */
import type { EditorCore } from "@/core";
import { createTimelineAudioBuffer } from "@/media/audio";
import type { SceneTracks } from "@/timeline";
import { isInventedText, type SpokenWord } from "./group";
import { CAPTION_MODELS, MODEL_CACHE, type CaptionLanguage, type CaptionModelId } from "./models";
import { planWindows } from "./windows";
import type { WorkerMessage, WorkerRequest } from "./worker";

const RATE = 16_000;

export type CaptionProgress =
	| { step: "preparing" }
	| { step: "download"; loaded: number; total: number }
	| { step: "loading" }
	| { step: "listening"; done: number; total: number };

/** Clips whose sound can be captioned, among the selected ones. */
export function selectedSoundIds(editor: EditorCore): string[] {
	return editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.filter(({ element }) => element.type === "video" || element.type === "audio")
		.map(({ element }) => element.id);
}

function onlyThese(tracks: SceneTracks, ids: Set<string>): SceneTracks {
	const keep = <T extends { elements: Array<{ id: string }> }>(track: T): T => ({
		...track,
		elements: track.elements.filter((element) => ids.has(element.id)),
	});
	return {
		...tracks,
		main: keep(tracks.main),
		overlay: tracks.overlay.map(keep),
		audio: tracks.audio.map(keep),
	} as SceneTracks;
}

let running: { worker: Worker; stop: () => void } | null = null;

/** Stops a running caption job. */
export function cancelCaptions(): void {
	running?.worker.terminate();
	running?.stop();
	running = null;
}

export async function transcribeTimeline({
	editor,
	model,
	language,
	clipIds,
	onProgress,
}: {
	editor: EditorCore;
	model: CaptionModelId;
	language: CaptionLanguage;
	/** Only these clips' sound; all sound when empty. */
	clipIds: string[];
	onProgress: (progress: CaptionProgress) => void;
}): Promise<SpokenWord[]> {
	onProgress({ step: "preparing" });
	const allTracks = editor.scenes.getActiveScene().tracks;
	const tracks = clipIds.length > 0 ? onlyThese(allTracks, new Set(clipIds)) : allTracks;
	const duration = editor.timeline.getTotalDuration();
	const buffer = await createTimelineAudioBuffer({
		tracks,
		mediaAssets: editor.media.getAssets(),
		duration,
		sampleRate: RATE,
	});
	if (!buffer) throw new Error("There is no sound on the timeline to caption");
	const audio = new Float32Array(buffer.length);
	for (let c = 0; c < buffer.numberOfChannels; c++) {
		const data = buffer.getChannelData(c);
		for (let i = 0; i < data.length; i++) audio[i] += data[i] / buffer.numberOfChannels;
	}
	const windows = planWindows(audio, RATE);
	if (windows.length === 0) throw new Error("No speech was heard (the sound is silent)");

	const repo = CAPTION_MODELS.find((m) => m.id === model)?.repo ?? CAPTION_MODELS[0].repo;
	cancelCaptions();
	// Compiled by "bun run build:workers" (part of every build).
	const worker = new Worker("/workers/auto-captions.js", { type: "module" });
	const words: SpokenWord[] = [];
	try {
		await new Promise<void>((resolve, reject) => {
			running = { worker, stop: () => reject(new Error("Cancelled")) };
			worker.onerror = (event) => reject(new Error(event.message || "The speech model stopped"));
			worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
				const message = event.data;
				switch (message.type) {
					case "download":
						onProgress({ step: "download", loaded: message.loaded, total: message.total });
						break;
					case "loading":
						onProgress({ step: "loading" });
						break;
					case "listening":
						onProgress({ step: "listening", done: message.done, total: message.total });
						break;
					case "words": {
						const text = message.words.map((w) => w.text).join("");
						// Whisper sometimes "hears" stock phrases in music: drop those.
						if (isInventedText(text) && message.words.length <= 8) break;
						words.push(...message.words.filter((w) => !isInventedText(w.text)));
						break;
					}
					case "done":
						resolve();
						break;
					case "error":
						reject(new Error(message.message));
						break;
				}
			};
			const request: WorkerRequest = {
				type: "transcribe",
				repo,
				language: language === "auto" ? null : language,
				audio,
				rate: RATE,
				windows,
			};
			worker.postMessage(request, [audio.buffer]);
		});
	} finally {
		worker.terminate();
		if (running?.worker === worker) running = null;
	}
	return words;
}

/** Size of the downloaded speech models, in bytes (0 if none). */
export async function downloadedModelsSize(): Promise<number> {
	try {
		if (!(await caches.has(MODEL_CACHE))) return 0;
		const cache = await caches.open(MODEL_CACHE);
		let total = 0;
		for (const request of await cache.keys()) {
			if (!/huggingface\.co/.test(request.url)) continue;
			const length = Number((await cache.match(request))?.headers.get("content-length") ?? 0);
			total += length;
		}
		return total;
	} catch {
		return 0;
	}
}

/** Frees the space used by downloaded speech models. */
export async function deleteDownloadedModels(): Promise<void> {
	try {
		await caches.delete(MODEL_CACHE);
	} catch {
		// Nothing stored.
	}
}
