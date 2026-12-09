// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * YouTube chapters from timeline bookmarks (pure, tested). YouTube shows
 * chapters when the description lists at least three times, the first at
 * 0:00, each chapter at least 10 seconds long.
 */
export interface Chapter {
	/** Seconds from the start. */
	start: number;
	title: string;
}

export function formatChapterTime(seconds: number, withHours: boolean): string {
	const s = Math.max(0, Math.floor(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = String(s % 60).padStart(2, "0");
	return withHours ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Chapters from bookmarks (seconds + optional notes); adds the 0:00 intro when missing. */
export function chaptersFromBookmarks(bookmarks: Array<{ seconds: number; note?: string }>, introTitle = "Intro"): Chapter[] {
	const sorted = bookmarks
		.filter((b) => Number.isFinite(b.seconds) && b.seconds >= 0)
		.sort((a, b) => a.seconds - b.seconds);
	const chapters: Chapter[] = [];
	for (const b of sorted) {
		const start = Math.floor(b.seconds);
		if (chapters.some((c) => c.start === start)) continue;
		chapters.push({ start, title: b.note?.trim() || "" });
	}
	if (chapters.length === 0 || chapters[0].start > 0) chapters.unshift({ start: 0, title: introTitle });
	return chapters.map((c, i) => ({ ...c, title: c.title || (i === 0 ? introTitle : `Chapter ${i}`) }));
}

export type ChapterProblem = "too-few" | "too-short" | "no-zero";

export function chapterProblems(chapters: Chapter[], totalSeconds: number): ChapterProblem[] {
	const problems: ChapterProblem[] = [];
	if (chapters.length < 3) problems.push("too-few");
	if (chapters[0]?.start !== 0) problems.push("no-zero");
	const ends = [...chapters.slice(1).map((c) => c.start), totalSeconds];
	if (chapters.some((c, i) => ends[i] - c.start < 10)) problems.push("too-short");
	return problems;
}

export function chaptersText(chapters: Chapter[], totalSeconds: number): string {
	const withHours = totalSeconds >= 3600;
	return chapters.map((c) => `${formatChapterTime(c.start, withHours)} ${c.title}`).join("\n");
}
