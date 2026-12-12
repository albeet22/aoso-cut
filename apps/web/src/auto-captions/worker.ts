// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/// <reference lib="webworker" />
/**
 * Runs the speech model away from the screen thread: downloads it once
 * (kept in the browser cache), then turns 16 kHz sound into timed words.
 */
import { env, pipeline } from "@huggingface/transformers";
import { type CaptionDevice, MODEL_DTYPES } from "./models";
import type { AudioWindow } from "./windows";

env.allowLocalModels = false;
env.useBrowserCache = true;

export type WorkerRequest = {
	type: "transcribe";
	repo: string;
	device: CaptionDevice;
	language: string | null;
	audio: Float32Array;
	rate: number;
	windows: AudioWindow[];
};

export type WorkerMessage =
	| { type: "download"; loaded: number; total: number }
	| { type: "loading"; device: CaptionDevice }
	| { type: "fallback"; reason: string }
	| { type: "listening"; done: number; total: number }
	| { type: "words"; words: Array<{ text: string; start: number; end: number }>; window: number }
	| { type: "done" }
	| { type: "error"; message: string };

type Transcriber = (
	audio: Float32Array,
	options: Record<string, unknown>,
) => Promise<{ text: string; chunks?: Array<{ text: string; timestamp: [number, number | null] }> }>;

let loaded: { key: string; run: Transcriber } | null = null;

const post = (message: WorkerMessage) => (self as unknown as Worker).postMessage(message);

async function load(repo: string, device: CaptionDevice): Promise<Transcriber> {
	const key = `${repo}|${device}`;
	if (loaded?.key === key) return loaded.run;
	loaded = null;
	const make = () => pipeline("automatic-speech-recognition", repo, {
		device,
		dtype: MODEL_DTYPES[device],
		progress_callback: (info: { status: string; loaded?: number; total?: number }) => {
			if (info.status === "progress_total" && info.total) post({ type: "download", loaded: info.loaded ?? 0, total: info.total });
		},
	});
	// The model host sometimes answers "busy" (429): wait and try again.
	let run: Transcriber | null = null;
	for (let attempt = 0; !run; attempt++) {
		try {
			run = (await make()) as unknown as Transcriber;
		} catch (error) {
			const busy = /\b(429|503)\b/.test(error instanceof Error ? error.message : String(error));
			if (!busy || attempt >= 3) throw error;
			await new Promise((resolve) => setTimeout(resolve, 5000 * (attempt + 1)));
		}
	}
	loaded = { key, run };
	return run;
}

async function listen(request: WorkerRequest, device: CaptionDevice): Promise<void> {
	const run = await load(request.repo, device);
	post({ type: "loading", device });
	const total = request.windows.length;
	for (let index = 0; index < total; index++) {
		post({ type: "listening", done: index, total });
		const { start, end } = request.windows[index];
		const offset = start / request.rate;
		const output = await run(request.audio.subarray(start, end), {
			return_timestamps: "word",
			task: "transcribe",
			...(request.language ? { language: request.language } : {}),
		});
		const words = (output.chunks ?? []).map((chunk) => {
			const [from, to] = chunk.timestamp;
			return { text: chunk.text, start: offset + from, end: offset + (to ?? from + 0.4) };
		});
		post({ type: "words", words, window: index });
	}
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
	const request = event.data;
	try {
		try {
			await listen(request, request.device);
		} catch (error) {
			// The graphics card didn't work out: the processor always does.
			if (request.device !== "webgpu") throw error;
			loaded = null;
			post({ type: "fallback", reason: error instanceof Error ? error.message : String(error) });
			await listen(request, "wasm");
		}
		post({ type: "done" });
	} catch (error) {
		post({ type: "error", message: error instanceof Error ? error.message : String(error) });
	}
};
