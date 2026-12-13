// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/// <reference lib="webworker" />
/** Translates caption texts with OPUS-MT models, away from the screen thread. */
import { env, pipeline } from "@huggingface/transformers";

env.allowLocalModels = false;
env.useBrowserCache = true;

export type TranslateRequest = { texts: string[]; route: string[] };
export type TranslateMessage =
	| { type: "download"; loaded: number; total: number }
	| { type: "working"; done: number; total: number }
	| { type: "done"; texts: string[] }
	| { type: "error"; message: string };

type Translator = (texts: string[], options?: Record<string, unknown>) => Promise<Array<{ translation_text: string }>>;

const post = (message: TranslateMessage) => (self as unknown as Worker).postMessage(message);

async function load(repo: string): Promise<Translator> {
	for (let attempt = 0; ; attempt++) {
		try {
			return (await pipeline("translation", repo, {
				dtype: "q8",
				progress_callback: (info: { status: string; loaded?: number; total?: number }) => {
					if (info.status === "progress_total" && info.total) post({ type: "download", loaded: info.loaded ?? 0, total: info.total });
				},
			})) as unknown as Translator;
		} catch (error) {
			const busy = /\b(429|503)\b/.test(error instanceof Error ? error.message : String(error));
			if (!busy || attempt >= 3) throw error;
			await new Promise((resolve) => setTimeout(resolve, 5000 * (attempt + 1)));
		}
	}
}

self.onmessage = async (event: MessageEvent<TranslateRequest>) => {
	const { route } = event.data;
	let texts = event.data.texts;
	try {
		const total = texts.length * route.length;
		let done = 0;
		for (const repo of route) {
			const translate = await load(repo);
			const out: string[] = [];
			const BATCH = 6;
			for (let i = 0; i < texts.length; i += BATCH) {
				const batch = texts.slice(i, i + BATCH);
				const result = await translate(batch, { max_new_tokens: 128 });
				out.push(...result.map((r) => r.translation_text.trim()));
				done += batch.length;
				post({ type: "working", done, total });
			}
			texts = out;
		}
		post({ type: "done", texts });
	} catch (error) {
		post({ type: "error", message: error instanceof Error ? error.message : String(error) });
	}
};
