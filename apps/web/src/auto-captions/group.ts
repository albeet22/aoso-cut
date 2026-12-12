// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { CaptionChunk } from "@/subtitles/types";

/** One spoken word with its time on the timeline, in seconds. */
export interface SpokenWord {
	text: string;
	start: number;
	end: number;
}

export type CaptionLength = 1 | 3 | "sentence";

const SENTENCE_END = /[.!?؟…]$/;
const PAUSE_MARK = /[,،;؛:]$/;

/** Phrases Whisper is known to invent over music or silence. */
const INVENTED = [
	/ترجمة\s+نانسي\s+قنقر/,
	/اشتركوا?\s+في\s+القناة/,
	/^\s*شكرا\s+(لكم\s+)?(على|للمشاهدة)/,
	/^\s*موسيقى\s*$/,
	/thanks? for watching/i,
	/subtitles? by/i,
	/^\s*\[?(music|موسيقى|applause|تصفيق)\]?\s*$/i,
];

export function isInventedText(text: string): boolean {
	return INVENTED.some((pattern) => pattern.test(text));
}

/**
 * Groups words into captions: up to `length` words (or a sentence of up to
 * 7 words), never across a pause longer than 0.7 s, never longer than 3.5 s.
 */
export function groupWords(words: SpokenWord[], length: CaptionLength): CaptionChunk[] {
	const maxWords = length === "sentence" ? 7 : length;
	const chunks: CaptionChunk[] = [];
	let current: SpokenWord[] = [];
	const flush = () => {
		if (current.length === 0) return;
		const text = current.map((w) => w.text).join(" ").replace(/\s+/g, " ").trim();
		const start = current[0].start;
		const end = Math.max(current.at(-1)?.end ?? start, start + 0.25);
		if (text) chunks.push({ text, startTime: start, duration: end - start });
		current = [];
	};
	const clean = words.map((w) => ({ ...w, text: w.text.trim() })).filter((w) => w.text);
	for (let index = 0; index < clean.length; index++) {
		const word = clean[index];
		const last = current.at(-1);
		if (last && (word.start - last.end > 0.7 || word.end - current[0].start > 3.5)) flush();
		current.push(word);
		// Don't leave the last word of a sentence alone on the next caption.
		const next = clean[index + 1];
		const orphan = next && SENTENCE_END.test(next.text) && maxWords > 1 && next.start - word.end <= 0.7;
		const full = current.length >= maxWords + (orphan ? 1 : 0);
		const sentenceDone = SENTENCE_END.test(word.text) || (length === "sentence" && PAUSE_MARK.test(word.text) && current.length >= 3);
		if (full || sentenceDone) flush();
	}
	flush();
	// Captions never overlap: each ends where the next begins at the latest.
	for (let i = 0; i < chunks.length - 1; i++) {
		const next = chunks[i + 1].startTime;
		if (chunks[i].startTime + chunks[i].duration > next) chunks[i].duration = Math.max(0.1, next - chunks[i].startTime);
	}
	return chunks;
}
