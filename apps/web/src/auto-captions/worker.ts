// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/// <reference lib="webworker" />
/**
 * Runs the speech model away from the screen thread: downloads it once
 * (kept in the browser cache), then turns 16 kHz sound into timed words.
 */
import { env, pipeline } from "@huggingface/transformers";
import type { AudioWindow } from "./windows";

env.allowLocalModels = false;
env.useBrowserCache = true;

export type WorkerRequest = {
	type: "transcribe";
	repo: string;
	language: string | null;
	audio: Float32Array;
	rate: number;
	windows: AudioWindow[];
};

export type WorkerMessage =
	| { type: "download"; loaded: number; total: number }
	| { type: "loading" }
	| { type: "listening"; done: number; total: number }
	| { type: "words"; words: Array<{ text: string; start: number; end: number }>; window: number }
	| { type: "done" }
	| { type: "error"; message: string };

type Transcriber = (
	audio: Float32Array,
	options: Record<string, unknown>,
) => Promise<{ text: string; chunks?: Array<{ text: string; timestamp: [number, number | null] }> }>;

let loaded: { repo: string; run: Transcriber } | null = null;

const post = (message: WorkerMessage) => (self as unknown as Worker).postMessage(message);

async function load(repo: string): Promise<Transcriber> {
	if (loaded?.repo === repo) return loaded.run;
	loaded = null;
	const run = (await pipeline("automatic-speech-recognition", repo, {
		device: "wasm",
		dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
		progress_callback: (info: { status: string; loaded?: number; total?: number }) => {
			if (info.status === "progress_total" && info.total) post({ type: "download", loaded: info.loaded ?? 0, total: info.total });
		},
	})) as unknown as Transcriber;
	loaded = { repo, run };
	return run;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
	const request = event.data;
	try {
		const run = await load(request.repo);
		post({ type: "loading" });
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
		post({ type: "done" });
	} catch (error) {
		post({ type: "error", message: error instanceof Error ? error.message : String(error) });
	}
};
