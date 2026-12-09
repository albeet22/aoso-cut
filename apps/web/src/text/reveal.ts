// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Animated captions: typewriter, word-by-word and karaoke. A reveal says how
 * many characters (newlines excluded) are shown or highlighted at a moment.
 */

export type TextRevealType = "typewriter" | "words" | "karaoke";

export interface TextReveal {
	type: TextRevealType;
	/** Karaoke highlight colour. */
	color?: string;
}

export const TEXT_REVEAL_PRESETS: Array<{ type: TextRevealType; name: string; hint: string }> = [
	{ type: "typewriter", name: "Typewriter", hint: "Letters appear one by one" },
	{ type: "words", name: "Word by word", hint: "Words appear one by one" },
	{ type: "karaoke", name: "Karaoke", hint: "Colour sweeps over the words" },
];

export const DEFAULT_KARAOKE_COLOR = "#ffd23f";

/** What the renderer needs for one frame. */
export interface RevealFrame {
	/** Characters (newlines excluded) shown or highlighted. */
	chars: number;
	mode: "hide" | "highlight";
	color?: string;
}

/** Share of the clip the reveal takes; the rest keeps the full text readable. */
function revealShare(type: TextRevealType): number {
	return type === "karaoke" ? 0.95 : 0.7;
}

/** End index (exclusive, newlines excluded) of each word. Exported for tests. */
export function wordEnds(content: string): number[] {
	const flat = content.replace(/\n/g, "");
	const ends: number[] = [];
	const pattern = /\S+/g;
	for (let match = pattern.exec(flat); match; match = pattern.exec(flat)) {
		ends.push(match.index + match[0].length);
	}
	return ends;
}

export function revealFrame({
	reveal,
	content,
	localTime,
	duration,
}: {
	reveal: TextReveal | undefined | null;
	content: string;
	/** Seconds since the clip started. */
	localTime: number;
	/** Clip length in seconds. */
	duration: number;
}): RevealFrame | null {
	if (!reveal || duration <= 0) return null;
	const total = content.replace(/\n/g, "").length;
	if (total === 0) return null;
	const progress = Math.min(1, Math.max(0, localTime / (duration * revealShare(reveal.type))));

	if (reveal.type === "typewriter") {
		return { chars: Math.floor(progress * total + 1e-9), mode: "hide" };
	}
	const ends = wordEnds(content);
	if (ends.length === 0) return null;
	if (reveal.type === "words") {
		const shown = Math.min(ends.length, Math.floor(progress * ends.length) + 1);
		return { chars: ends[shown - 1], mode: "hide" };
	}
	const done = Math.min(ends.length, Math.floor(progress * ends.length + 1e-9));
	return {
		chars: done === 0 ? 0 : ends[done - 1],
		mode: "highlight",
		color: reveal.color ?? DEFAULT_KARAOKE_COLOR,
	};
}

/** True for text that reads right to left (Arabic, Hebrew, Persian, Urdu). */
export function isRtlText(text: string): boolean {
	return /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(text);
}
