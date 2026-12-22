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
import { IS_ANDROID_APP } from "@/app-target";
import { CAPTION_MODELS, MODEL_CACHE, type CaptionDevice, type CaptionLanguage, type CaptionModelId } from "./models";
import { planWindows } from "./windows";
import type { WorkerMessage, WorkerRequest } from "./worker";

const RATE = 16_000;

export type CaptionProgress =
	| { step: "preparing" }
	| { step: "download"; loaded: number; total: number }
	| { step: "loading"; device: CaptionDevice }
	| { step: "listening"; done: number; total: number };

let gpuCheck: Promise<boolean> | null = null;

/**
 * Whether the computer's graphics card can run the speech model. Phones use
 * the processor (their browsers' graphics support is too uneven).
 */
export function canUseGpu(): Promise<boolean> {
	gpuCheck ??= (async () => {
		if (IS_ANDROID_APP || typeof navigator === "undefined") return false;
		if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return false;
		type Gpu = { requestAdapter: () => Promise<unknown> };
		// The preview may have hidden a GPU that can't draw on a canvas; it can still compute.
		const gpu =
			(navigator as Navigator & { gpu?: Gpu }).gpu ?? (window as unknown as { __aosoHiddenGpu?: Gpu }).__aosoHiddenGpu;
		if (!gpu) return false;
		try {
			return Boolean(await gpu.requestAdapter());
		} catch {
			return false;
		}
	})();
	return gpuCheck;
}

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
	device = "wasm",
	onProgress,
}: {
	editor: EditorCore;
	model: CaptionModelId;
	/** "webgpu" uses the graphics card, falling back to the processor. */
	device?: CaptionDevice;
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
	return transcribeSamples({ audio: toMonoSamples(buffer), model, language, device, onProgress });
}

/** The rate the speech model listens at. */
export const SPEECH_RATE = RATE;

export function toMonoSamples(buffer: AudioBuffer): Float32Array<ArrayBuffer> {
	const audio = new Float32Array(buffer.length);
	for (let c = 0; c < buffer.numberOfChannels; c++) {
		const data = buffer.getChannelData(c);
		for (let i = 0; i < data.length; i++) audio[i] += data[i] / buffer.numberOfChannels;
	}
	return audio;
}

/** The words in mono sound at SPEECH_RATE, with their times in seconds. `audio` is handed over to the worker. */
export async function transcribeSamples({
	audio,
	model,
	language,
	device = "wasm",
	onProgress,
}: {
	audio: Float32Array<ArrayBuffer>;
	model: CaptionModelId;
	device?: CaptionDevice;
	language: CaptionLanguage;
	onProgress: (progress: CaptionProgress) => void;
}): Promise<SpokenWord[]> {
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
						onProgress({ step: "loading", device: message.device });
						break;
					case "fallback":
						// Starting over on the processor: forget what the graphics card heard.
						console.warn("Captions: graphics card failed, using the processor:", message.reason);
						words.length = 0;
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
				device,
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
