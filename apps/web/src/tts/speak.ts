// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Turns text into speech on this device, through the text-to-speech worker. */
import { TTS_CACHE, type TtsDevice } from "./source";
import { splitSentences, type TtsLanguage } from "./text";
import type { TtsMessage, TtsRequest } from "./worker";

export type TtsProgress =
	| { step: "download"; loaded: number; total: number }
	| { step: "loading"; device: TtsDevice }
	| { step: "speaking"; done: number; total: number };

export interface SpokenSentence {
	text: string;
	/** Seconds from the start of the speech. */
	start: number;
	end: number;
}

export interface Speech {
	audio: Float32Array;
	sampleRate: number;
	sentences: SpokenSentence[];
	seconds: number;
}

/** Silence between sentences, in seconds. */
export const SENTENCE_GAP = 0.3;

let worker: Worker | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let busy = false;
/** Ends the speech being made (set while one is). */
let stopCurrent: (() => void) | null = null;

/** The worker keeps the model in memory for a minute after use, then lets it go. */
function getWorker(): Worker {
	if (idle) clearTimeout(idle);
	idle = null;
	worker ??= new Worker("/workers/tts.js", { type: "module" });
	return worker;
}

function releaseLater() {
	if (idle) clearTimeout(idle);
	idle = setTimeout(() => {
		worker?.terminate();
		worker = null;
	}, 60_000);
}

/**
 * Stops the speech being made, at once, even in the middle of the first
 * download (the parts already downloaded are kept).
 */
export function cancelSpeech() {
	stopCurrent?.();
}

/** Joins sentence audio with short gaps, and notes when each sentence is heard. */
export function joinSentences(parts: Array<{ text: string; audio: Float32Array }>, sampleRate: number): Speech {
	const gap = Math.round(SENTENCE_GAP * sampleRate);
	const spoken = parts.filter((p) => p.audio.length > 0);
	const total = spoken.reduce((sum, p) => sum + p.audio.length, 0) + gap * Math.max(0, spoken.length - 1);
	const audio = new Float32Array(total);
	const sentences: SpokenSentence[] = [];
	let at = 0;
	spoken.forEach((p, i) => {
		if (i > 0) at += gap;
		audio.set(p.audio, at);
		sentences.push({ text: p.text, start: at / sampleRate, end: (at + p.audio.length) / sampleRate });
		at += p.audio.length;
	});
	return { audio, sampleRate, sentences, seconds: total / sampleRate };
}

export async function synthesize({
	text,
	lang,
	voice,
	speed,
	steps,
	device,
	onProgress,
}: {
	text: string;
	lang: TtsLanguage;
	voice: string;
	speed: number;
	steps: number;
	device: TtsDevice;
	onProgress?: (progress: TtsProgress) => void;
}): Promise<Speech> {
	if (busy) throw new Error("Speech is already being made. Wait for it to finish.");
	const sentences = splitSentences(text, lang === "ja" || lang === "ko" ? 120 : 300);
	if (sentences.length === 0) throw new Error("Write some text first.");
	busy = true;
	const w = getWorker();
	try {
		return await new Promise<Speech>((resolve, reject) => {
			stopCurrent = () => reject(new Error("cancelled"));
			const audio: Float32Array[] = [];
			w.onerror = (event) => reject(new Error(event.message || "The speech worker stopped."));
			w.onmessage = (event: MessageEvent<TtsMessage>) => {
				const m = event.data;
				switch (m.type) {
					case "download":
						onProgress?.({ step: "download", loaded: m.loaded, total: m.total });
						break;
					case "loading":
						onProgress?.({ step: "loading", device: m.device });
						break;
					case "fallback":
						console.warn("Text to speech:", m.reason);
						break;
					case "working":
						onProgress?.({ step: "speaking", done: m.done, total: m.total });
						break;
					case "sentence":
						audio[m.index] = m.audio;
						break;
					case "done":
						resolve(joinSentences(sentences.map((s, i) => ({ text: s, audio: audio[i] ?? new Float32Array(0) })), m.sampleRate));
						break;
					case "error":
						reject(new Error(m.message));
						break;
				}
			};
			w.postMessage({ type: "speak", sentences, lang, voice, speed, steps, device } satisfies TtsRequest);
		});
	} catch (error) {
		// A failed or stopped run may leave the worker half way: start a new one next time.
		worker?.terminate();
		worker = null;
		throw error;
	} finally {
		busy = false;
		stopCurrent = null;
		if (worker) releaseLater();
	}
}

/** Size of the downloaded voice model, in bytes (0 if none). */
export async function downloadedSpeechSize(): Promise<number> {
	try {
		if (!(await caches.has(TTS_CACHE))) return 0;
		const cache = await caches.open(TTS_CACHE);
		let total = 0;
		for (const request of await cache.keys()) {
			total += Number((await cache.match(request))?.headers.get("content-length") ?? 0);
		}
		return total;
	} catch {
		return 0;
	}
}

/** Frees the space used by the voice model. */
export async function deleteDownloadedSpeech(): Promise<void> {
	worker?.terminate();
	worker = null;
	try {
		await caches.delete(TTS_CACHE);
	} catch {
		// Nothing stored.
	}
}

/** Whether this device can run the model on its graphics card. */
export async function canUseGpuForSpeech(): Promise<boolean> {
	try {
		type Adapter = { isFallbackAdapter?: boolean; info?: { isFallbackAdapter?: boolean; architecture?: string; vendor?: string } };
		const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<Adapter | null> } }).gpu;
		if (!gpu) return false;
		const adapter = await gpu.requestAdapter();
		if (!adapter) return false;
		// A software "graphics card" is slower than the processor.
		const info = adapter.info;
		if (adapter.isFallbackAdapter || info?.isFallbackAdapter) return false;
		return !/swiftshader|llvmpipe|software/i.test(`${info?.architecture ?? ""} ${info?.vendor ?? ""}`);
	} catch {
		return false;
	}
}
