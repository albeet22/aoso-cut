// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Letter-by-letter text animation. Each letter (each word in joined scripts
 * like Arabic, so the letters stay connected) moves on its own, one after
 * another.
 */

export type LetterStyle = "pop" | "drop" | "rise" | "spin" | "slide" | "wave" | "bounce" | "swing" | "jitter";

export interface LetterAnim {
	style: LetterStyle;
	/** 0.5 (slow) .. 2 (fast). */
	speed: number;
	/** Also play the animation backwards at the end of the clip (entrance styles). */
	out?: boolean;
}

export const LETTER_STYLES: Array<{ id: LetterStyle; name: string; loop: boolean }> = [
	{ id: "pop", name: "Pop", loop: false },
	{ id: "drop", name: "Drop", loop: false },
	{ id: "rise", name: "Rise", loop: false },
	{ id: "spin", name: "Spin", loop: false },
	{ id: "slide", name: "Slide", loop: false },
	{ id: "wave", name: "Wave", loop: true },
	{ id: "bounce", name: "Bounce", loop: true },
	{ id: "swing", name: "Swing", loop: true },
	{ id: "jitter", name: "Jitter", loop: true },
];

export interface LetterFrame {
	anim: LetterAnim;
	/** Seconds since the clip started. */
	time: number;
	/** Clip length in seconds. */
	duration: number;
}

/** Offsets in em, rotation in radians. */
export interface LetterPose {
	dx: number;
	dy: number;
	rotate: number;
	scale: number;
	alpha: number;
}

const REST: LetterPose = { dx: 0, dy: 0, rotate: 0, scale: 1, alpha: 1 };

const JOINED = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u0700-\u074F]/;

export interface LetterUnit {
	text: string;
	/** Index in the line (UTF-16). */
	start: number;
	/** Spaces are measured but not drawn or counted. */
	space: boolean;
}

/** Letters, or words for joined scripts. */
export function letterUnits(line: string): LetterUnit[] {
	const units: LetterUnit[] = [];
	if (JOINED.test(line)) {
		const pattern = /\s+|\S+/g;
		for (let m = pattern.exec(line); m; m = pattern.exec(line)) {
			units.push({ text: m[0], start: m.index, space: /^\s+$/.test(m[0]) });
		}
		return units;
	}
	const Segmenter = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment: (s: string) => Iterable<{ segment: string; index: number }> } }).Segmenter;
	if (Segmenter) {
		for (const s of new Segmenter(undefined, { granularity: "grapheme" }).segment(line)) {
			units.push({ text: s.segment, start: s.index, space: /^\s+$/.test(s.segment) });
		}
		return units;
	}
	let index = 0;
	for (const ch of line) {
		units.push({ text: ch, start: index, space: /^\s+$/.test(ch) });
		index += ch.length;
	}
	return units;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
function easeOutBack(t: number): number {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}
function easeOutBounce(t: number): number {
	const n = 7.5625;
	const d = 2.75;
	if (t < 1 / d) return n * t * t;
	if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
	if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
	return n * (t -= 2.625 / d) * t + 0.984375;
}
function hash(a: number, b: number): number {
	const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
	return x - Math.floor(x);
}

export function isLoopStyle(style: LetterStyle): boolean {
	return LETTER_STYLES.find((s) => s.id === style)?.loop ?? false;
}

/** How long one letter's entrance lasts, and the gap between letters. */
export function letterTiming(count: number, duration: number, speed: number): { length: number; stagger: number } {
	const s = Math.max(0.25, Math.min(3, speed || 1));
	const length = Math.min(0.5 / s, Math.max(0.1, duration * 0.4));
	const budget = Math.max(0, Math.min(duration * 0.5, 2.5 / s) - length);
	const stagger = count > 1 ? Math.min(0.08 / s, budget / (count - 1)) : 0;
	return { length, stagger };
}

/** Pose of letter `index` of `count` at this frame. */
export function letterPose(frame: LetterFrame, index: number, count: number): LetterPose {
	const { anim, time, duration } = frame;
	const speed = Math.max(0.25, Math.min(3, anim.speed || 1));
	switch (anim.style) {
		case "wave":
			return { ...REST, dy: Math.sin(2 * Math.PI * time * 0.8 * speed - index * 0.55) * 0.16 };
		case "bounce":
			return { ...REST, dy: -Math.abs(Math.sin(Math.PI * time * 1.6 * speed - index * 0.35)) * 0.28 };
		case "swing":
			return { ...REST, rotate: Math.sin(2 * Math.PI * time * 0.7 * speed - index * 0.4) * 0.3 };
		case "jitter": {
			const tick = Math.floor(time * 12 * speed);
			return {
				...REST,
				rotate: (hash(index, tick) - 0.5) * 0.22,
				dx: (hash(index + 7, tick) - 0.5) * 0.06,
				dy: (hash(index + 13, tick) - 0.5) * 0.06,
			};
		}
	}
	const { length, stagger } = letterTiming(count, duration, speed);
	const enter = clamp01((time - index * stagger) / length);
	const leave = anim.out ? clamp01((duration - time - (count - 1 - index) * stagger) / length) : 1;
	const p = Math.min(enter, leave);
	if (p >= 1) return REST;
	switch (anim.style) {
		case "pop":
			return { ...REST, scale: Math.max(0, easeOutBack(p)), alpha: clamp01(p * 3) };
		case "drop":
			return { ...REST, dy: -(1 - easeOutBounce(p)) * 1.4, alpha: clamp01(p * 4) };
		case "rise":
			return { ...REST, dy: (1 - easeOutCubic(p)) * 0.8, alpha: easeOutCubic(p) };
		case "spin":
			return { ...REST, rotate: -(1 - easeOutCubic(p)) * Math.PI, scale: easeOutCubic(p), alpha: clamp01(p * 2) };
		case "slide":
			return { ...REST, dx: -(1 - easeOutCubic(p)) * 1.2, alpha: easeOutCubic(p) };
	}
	return REST;
}

/** Paragraph direction like dir="auto": the first letter that has a direction decides. */
export function startsRightToLeft(line: string): boolean {
	const m = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]|[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.exec(line);
	return Boolean(m && /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(m[0]));
}
