// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Editing a video by its words (pure, tested). Words are kept by where they
 * are in the media file, so the text always follows the timeline: cuts,
 * moves, undo and redo need no bookkeeping.
 */
import { getClipTimeAtSourceTime, getSourceSpanAtClipTime } from "@/retime";
import { normaliseRanges, splitElementAt } from "@/smart-cut/ranges";
import type { AudioElement, SceneTracks, TimelineElement, TimelineTrack, VideoElement } from "@/timeline";
import { withEndLookOf, withStartLookOf } from "@/timeline/split-look";
import { roundMediaTime, TICKS_PER_SECOND } from "@/wasm";

/** A word heard in a media file, in seconds of the file. */
export interface HeardWord {
	text: string;
	start: number;
	end: number;
}

export interface MediaTranscript {
	words: HeardWord[];
	/** The parts of the file that were listened to (seconds). */
	heard: Array<[number, number]>;
}

export type Transcripts = Record<string, MediaTranscript>;

/** A word, or a pause between words, where it is on the timeline (ticks). */
export interface Token {
	id: string;
	kind: "word" | "pause";
	text: string;
	start: number;
	end: number;
	clipId: string;
	/** "um", "uh", "آه": said while thinking. */
	filler: boolean;
}

export interface Sentence {
	id: string;
	tokens: Token[];
}

export type SpeechClip = AudioElement | VideoElement;

/** Shorter gaps are breathing, not pauses. */
export const PAUSE_SECONDS = 0.6;
/** Sound kept on each side of a cut so words aren't clipped. */
const KEEP_SECONDS = 0.08;
/** Kept of a pause that is cut, on each side. */
const PAUSE_KEEP_SECONDS = 0.12;

const FILLERS = new Set([
	"um", "umm", "uh", "uhh", "uhm", "erm", "er", "ah", "ahh", "eh", "hmm", "hm", "mm", "mmm", "mhm",
	"اه", "اها", "ااه", "امم", "اممم", "ام", "همم", "هممم", "ايييه", "اااه", "ممم", "مم",
]);

const plain = (text: string) =>
	text
		.toLowerCase()
		.replace(/[\u064B-\u0652\u0640]/g, "")
		.replace(/[أإآ]/g, "ا")
		.replace(/[^\p{L}\p{N}]/gu, "");

export function isFiller(text: string): boolean {
	return FILLERS.has(plain(text));
}

export function speechMediaId(element: TimelineElement): string | null {
	if (element.type === "video") return element.mediaId;
	return element.type === "audio" && element.sourceType === "upload" ? element.mediaId : null;
}

/** The part of its file a clip plays, in seconds. */
export function clipSourceRange(element: SpeechClip): [number, number] {
	const from = element.trimStart / TICKS_PER_SECOND;
	const span = getSourceSpanAtClipTime({ clipTime: element.duration, retime: element.retime });
	return [from, from + span / TICKS_PER_SECOND];
}

const orderedTracks = (tracks: SceneTracks): TimelineTrack[] => [tracks.main, ...tracks.overlay, ...tracks.audio];

/** Clips whose words are known, in timeline order. */
export function speechClips(tracks: SceneTracks, transcripts: Transcripts): SpeechClip[] {
	return orderedTracks(tracks)
		.flatMap((track) => track.elements as TimelineElement[])
		.filter((element): element is SpeechClip => {
			const mediaId = speechMediaId(element);
			if (mediaId === null || !transcripts[mediaId]) return false;
			// Its sound was moved to a clip of its own: the words are read there.
			return !(element.type === "video" && element.isSourceAudioEnabled === false);
		})
		.sort((a, b) => a.startTime - b.startTime);
}

/** The words of the timeline as it is now, with the pauses between them. */
export function readTimeline(tracks: SceneTracks, transcripts: Transcripts): Token[] {
	const tokens: Token[] = [];
	for (const clip of speechClips(tracks, transcripts)) {
		const [from, to] = clipSourceRange(clip);
		const toTimeline = (seconds: number) =>
			clip.startTime +
			Math.min(
				clip.duration,
				Math.max(0, getClipTimeAtSourceTime({ sourceTime: (seconds - from) * TICKS_PER_SECOND, retime: clip.retime })),
			);
		let previousEnd: number | null = null;
		for (const word of transcripts[speechMediaId(clip) as string].words) {
			const middle = (word.start + word.end) / 2;
			if (middle < from || middle >= to) continue;
			const start = Math.max(toTimeline(word.start), previousEnd ?? clip.startTime);
			const end = Math.max(start, toTimeline(word.end));
			if (previousEnd !== null && start - previousEnd >= PAUSE_SECONDS * TICKS_PER_SECOND) {
				tokens.push({
					id: `${clip.id}:p${Math.round(word.start * 1000)}`,
					kind: "pause",
					text: "",
					start: previousEnd,
					end: start,
					clipId: clip.id,
					filler: false,
				});
			}
			tokens.push({
				id: `${clip.id}:${Math.round(word.start * 1000)}`,
				kind: "word",
				text: word.text.trim(),
				start,
				end,
				clipId: clip.id,
				filler: isFiller(word.text),
			});
			previousEnd = end;
		}
	}
	return tokens.sort((a, b) => a.start - b.start);
}

const SENTENCE_END = /[.!?؟…]$/;
const LONGEST_SENTENCE = 24;

/** Lines to read: up to the end of a sentence, a pause, or the next clip. */
export function toSentences(tokens: Token[]): Sentence[] {
	const sentences: Sentence[] = [];
	let current: Token[] = [];
	const flush = () => {
		if (current.length > 0) sentences.push({ id: current[0].id, tokens: current });
		current = [];
	};
	for (const token of tokens) {
		const last = current[current.length - 1];
		if (last && last.clipId !== token.clipId) flush();
		current.push(token);
		const words = current.filter((t) => t.kind === "word").length;
		if (token.kind === "pause" || SENTENCE_END.test(token.text) || words >= LONGEST_SENTENCE) flush();
	}
	flush();
	return sentences;
}

/**
 * Timeline ranges (ticks) to cut so the marked tokens go, with a natural
 * beat left between the words that stay.
 */
export function cutsFor({
	tokens,
	marked,
	tracks,
}: {
	tokens: Token[];
	marked: Set<string>;
	tracks: SceneTracks;
}): Array<[number, number]> {
	const clips = new Map(
		orderedTracks(tracks).flatMap((track) => (track.elements as TimelineElement[]).map((e) => [e.id, e] as const)),
	);
	const byClip = new Map<string, Token[]>();
	for (const token of tokens) byClip.set(token.clipId, [...(byClip.get(token.clipId) ?? []), token]);

	const ranges: Array<[number, number]> = [];
	for (const [clipId, list] of byClip) {
		const clip = clips.get(clipId);
		if (!clip) continue;
		const clipEnd = clip.startTime + clip.duration;
		for (let i = 0; i < list.length; i++) {
			if (!marked.has(list[i].id)) continue;
			let last = i;
			while (last + 1 < list.length && marked.has(list[last + 1].id)) last++;
			const run = list.slice(i, last + 1);
			i = last;
			if (run.every((token) => token.kind === "pause")) {
				const keep = Math.min(PAUSE_KEEP_SECONDS * TICKS_PER_SECOND, (run[0].end - run[0].start) / 3);
				ranges.push([run[0].start + keep, run[run.length - 1].end - keep]);
				continue;
			}
			const before = list[list.indexOf(run[0]) - 1];
			const after = list[last + 1];
			ranges.push([
				edge({ at: run[0].start, neighbour: before?.end ?? null, limit: clip.startTime, side: -1 }),
				edge({ at: run[run.length - 1].end, neighbour: after?.start ?? null, limit: clipEnd, side: 1 }),
			]);
		}
	}
	return normaliseRanges(ranges, 0, Number.MAX_SAFE_INTEGER, 1);
}

/** Where a cut begins (side -1) or ends (side 1) around the words that go. */
function edge({
	at,
	neighbour,
	limit,
	side,
}: {
	at: number;
	/** The nearest word that stays, null when there is none in the clip. */
	neighbour: number | null;
	/** The clip's own edge. */
	limit: number;
	side: -1 | 1;
}): number {
	const keep = KEEP_SECONDS * TICKS_PER_SECOND;
	if (neighbour === null) {
		// Nothing said beyond: take the short rest of the clip, keep a long one (it may show something).
		const rest = Math.abs(limit - at);
		return rest <= 0.5 * TICKS_PER_SECOND ? limit : at + side * keep;
	}
	const gap = Math.abs(neighbour - at);
	return neighbour - side * Math.min(keep, gap / 2);
}

/**
 * Takes ranges (ticks) out of the whole timeline and closes them. Clips that
 * speak are cut; everything else (titles, pictures, music) is shortened by
 * what was cut under it, so it isn't chopped into pieces.
 */
export function cutOutOfTimeline({
	tracks,
	ranges,
	speaking,
}: {
	tracks: SceneTracks;
	ranges: Array<[number, number]>;
	speaking: Set<string>;
}): SceneTracks {
	const cuts = normaliseRanges(ranges, 0, Number.MAX_SAFE_INTEGER, 1);
	if (cuts.length === 0) return tracks;
	const settle = (time: number) =>
		roundMediaTime({
			time: time - cuts.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(time, b) - a), 0),
		});

	const cutClip = (element: TimelineElement): TimelineElement[] => {
		const start = element.startTime;
		const end = start + element.duration;
		const inside = cuts.filter(([a, b]) => b > start && a < end);
		if (inside.length === 0) return [{ ...element, startTime: settle(start) }];
		if (!speaking.has(element.id)) return shorten(element, settle(start), settle(end) - settle(start));
		const pieces: TimelineElement[] = [];
		let rest: TimelineElement | null = element;
		for (const [a, b] of inside) {
			if (!rest) break;
			const atStart: [TimelineElement, TimelineElement] | null = splitElementAt(rest, a);
			if (atStart) pieces.push(atStart[0]);
			const middle: TimelineElement = atStart ? atStart[1] : rest;
			const atEnd: [TimelineElement, TimelineElement] | null = splitElementAt(middle, b);
			rest = atEnd ? atEnd[1] : null;
		}
		if (rest) pieces.push(rest);
		return pieces.map((piece, i) => {
			let look = piece;
			if (i === 0) look = withStartLookOf(look, element);
			if (i === pieces.length - 1) look = withEndLookOf(look, element);
			return { ...look, startTime: settle(piece.startTime) };
		});
	};

	const run = <T extends TimelineTrack>(track: T): T => ({
		...track,
		elements: withoutOverlap(
			(track.elements as TimelineElement[]).flatMap(cutClip).sort((a, b) => a.startTime - b.startTime),
		),
	});
	return {
		main: run(tracks.main),
		overlay: tracks.overlay.map((track) => run(track)).filter((track) => track.elements.length > 0),
		audio: tracks.audio.map((track) => run(track)).filter((track) => track.elements.length > 0),
	};
}

/** The same clip, playing from its start but ending earlier. */
function shorten(element: TimelineElement, startTime: number, duration: number): TimelineElement[] {
	if (duration <= 0) return [];
	const halves = splitElementAt(element, element.startTime + duration);
	const kept = halves ? withEndLookOf(halves[0], element) : element;
	return [{ ...kept, startTime: roundMediaTime({ time: startTime }) }];
}

/** Rounding may leave a tick of overlap at a cut. */
function withoutOverlap(elements: TimelineElement[]): TimelineElement[] {
	return elements.map((element, i) => {
		const next = elements[i + 1];
		const over = next ? element.startTime + element.duration - next.startTime : 0;
		if (over <= 0 || over >= element.duration) return element;
		return splitElementAt(element, element.startTime + element.duration - over)?.[0] ?? element;
	});
}

/** Parts of `wanted` not covered by `have` (seconds), ignoring slivers. */
export function missingRanges(wanted: [number, number], have: Array<[number, number]>): Array<[number, number]> {
	let left: Array<[number, number]> = [wanted];
	for (const [a, b] of have) {
		left = left.flatMap(([x, y]) => {
			if (b <= x || a >= y) return [[x, y] as [number, number]];
			const parts: Array<[number, number]> = [];
			if (a > x) parts.push([x, a]);
			if (b < y) parts.push([b, y]);
			return parts;
		});
	}
	return left.filter(([a, b]) => b - a >= 0.3);
}

/** Adds newly heard words, replacing what was known of the same part. */
export function mergeHeard(
	known: MediaTranscript | undefined,
	range: [number, number],
	words: HeardWord[],
): MediaTranscript {
	const outside = (known?.words ?? []).filter((w) => (w.start + w.end) / 2 < range[0] || (w.start + w.end) / 2 >= range[1]);
	const heard = normaliseRanges([...(known?.heard ?? []), range], 0, Number.MAX_SAFE_INTEGER, 0.001);
	return { words: [...outside, ...words].sort((a, b) => a.start - b.start), heard };
}
