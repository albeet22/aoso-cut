// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * "Translate captions": every caption (or the selected ones) is translated on
 * this device. Bilingual keeps the original with the translation as a second
 * line under it; Replace swaps the words. Each caption keeps its style and
 * animation, and its bottom edge stays where it was.
 */
import type { EditorCore } from "@/core";
import { getCaptionTargets } from "@/subtitles/caption-style";
import { wrapSubtitleText } from "@/subtitles/build-subtitle-text-element";
import { FONT_SIZE_SCALE_REFERENCE } from "@/text/typography";
import type { TextElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { detectLanguage, type LangCode, translationRoute } from "./languages";
import type { TranslateMessage, TranslateRequest } from "./worker";

export type TranslateProgress = { step: "download"; loaded: number; total: number } | { step: "working"; done: number; total: number };
export type TranslateMode = "bilingual" | "replace";

let running: { worker: Worker; stop: () => void } | null = null;

export function cancelTranslation(): void {
	running?.worker.terminate();
	running?.stop();
	running = null;
}

function runWorker(request: TranslateRequest, onProgress: (p: TranslateProgress) => void): Promise<string[]> {
	cancelTranslation();
	const worker = new Worker("/workers/translate.js", { type: "module" });
	return new Promise<string[]>((resolve, reject) => {
		running = { worker, stop: () => reject(new Error("Cancelled")) };
		worker.onerror = (event) => reject(new Error(event.message || "Translation stopped"));
		worker.onmessage = (event: MessageEvent<TranslateMessage>) => {
			const m = event.data;
			if (m.type === "download") onProgress({ step: "download", loaded: m.loaded, total: m.total });
			else if (m.type === "working") onProgress({ step: "working", done: m.done, total: m.total });
			else if (m.type === "error") reject(new Error(m.message));
			else resolve(m.texts);
		};
		worker.postMessage(request);
	}).finally(() => {
		worker.terminate();
		if (running?.worker === worker) running = null;
	});
}

const lineCount = (text: string) => text.split("\n").length;
const words = (text: string) => text.split(/\s+/).filter(Boolean);
const SENTENCE_END = /[.!?؟…]["')\]]*$/;

/** The model sometimes adds stray marks around short lines. */
export function cleanTranslation(text: string): string {
	return text.replace(/^[\s*•·-]+/, "").replace(/\s*\*+\s*/g, " ").replace(/\.{4,}/g, "...").replace(/\s+/g, " ").trim();
}

/**
 * Captions are often parts of one sentence, and translating half a sentence
 * goes badly: consecutive captions are joined into sentences (ending at a full
 * stop, a pause over a second, or 6 captions).
 */
export function sentenceGroups(items: Array<{ text: string; start: number; end: number }>): number[][] {
	const groups: number[][] = [];
	let current: number[] = [];
	items.forEach((item, i) => {
		const previous = current.length ? items[current[current.length - 1]] : null;
		if (previous && (item.start - previous.end > 1 || current.length >= 6)) {
			groups.push(current);
			current = [];
		}
		current.push(i);
		if (SENTENCE_END.test(item.text)) {
			groups.push(current);
			current = [];
		}
	});
	if (current.length) groups.push(current);
	return groups;
}

/** Splits a translated sentence over its captions, in proportion to their length. */
export function splitTranslation(translation: string, originals: string[]): string[] {
	const target = words(translation);
	if (originals.length === 1) return [target.join(" ")];
	const weights = originals.map((t) => Math.max(1, words(t).length));
	const totalWeight = weights.reduce((a, b) => a + b, 0);
	const parts: string[] = [];
	let used = 0;
	let acc = 0;
	weights.forEach((w, i) => {
		acc += w;
		const remainingCaptions = originals.length - i - 1;
		let end = i === originals.length - 1 ? target.length : Math.round((acc / totalWeight) * target.length);
		end = Math.max(end, Math.min(used + 1, target.length - remainingCaptions));
		end = Math.min(end, target.length - remainingCaptions);
		parts.push(target.slice(used, Math.max(used, end)).join(" "));
		used = Math.max(used, end);
	});
	return parts;
}

export async function translateCaptions({
	editor,
	from,
	to,
	mode,
	onProgress,
}: {
	editor: EditorCore;
	from: LangCode | "auto";
	to: LangCode;
	mode: TranslateMode;
	onProgress: (p: TranslateProgress) => void;
}): Promise<number> {
	const targets = getCaptionTargets(editor);
	if (targets.length === 0) throw new Error("Add captions first (Auto captions or Import subtitles)");
	targets.sort((a, b) => a.element.startTime - b.element.startTime);
	const texts = targets.map(({ element }) => String(element.params.content ?? "").replace(/\s*\n\s*/g, " ").trim());
	const source = from === "auto" ? detectLanguage(texts) : from;
	const route = translationRoute(source, to);
	if (!route) throw new Error("This pair of languages isn't available yet");
	if (route.length === 0) throw new Error("The captions are already in that language");
	const groups = sentenceGroups(
		targets.map(({ element }, i) => ({ text: texts[i], start: element.startTime, end: element.startTime + element.duration })).map((x) => ({
			...x,
			start: x.start / TICKS_PER_SECOND,
			end: x.end / TICKS_PER_SECOND,
		})),
	);
	const sentences = await runWorker({ texts: groups.map((g) => g.map((i) => texts[i]).join(" ")), route }, onProgress);
	const translated: string[] = new Array(texts.length).fill("");
	groups.forEach((group, g) => {
		const parts = splitTranslation(cleanTranslation(sentences[g] ?? ""), group.map((i) => texts[i]));
		group.forEach((index, k) => {
			translated[index] = parts[k] ?? "";
		});
	});

	const canvasSize = editor.project.getActive().settings.canvasSize;
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas is not available");
	editor.timeline.updateElements({
		updates: targets.map(({ trackId, element }, i) => {
			const p = element.params as Record<string, unknown>;
			const fontSize = Number(p.fontSize ?? 5);
			const scaled = fontSize * (canvasSize.height / FONT_SIZE_SCALE_REFERENCE);
			ctx.font = `${p.fontStyle === "italic" ? "italic" : "normal"} ${p.fontWeight ?? "normal"} ${scaled}px ${p.fontFamily ?? "Arial"}, sans-serif`;
			const wrapped = wrapSubtitleText({ ctx, text: translated[i] ?? "", maxWidth: canvasSize.width * 0.9 });
			const original = String(p.content ?? "");
			const lineHeight = scaled * Number(p.lineHeight ?? 1.2);
			const content = mode === "bilingual" ? `${original}\n${wrapped}` : wrapped;
			// Keep the bottom edge in place as lines are added or removed.
			const dy = ((lineCount(original) - lineCount(content)) * lineHeight) / 2;
			return {
				trackId,
				elementId: element.id,
				patch: {
					params: { ...element.params, content, "transform.positionY": Number(p["transform.positionY"] ?? 0) + dy },
				} as Partial<TextElement>,
			};
		}),
	});
	return targets.length;
}
