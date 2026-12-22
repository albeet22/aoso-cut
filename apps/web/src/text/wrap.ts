// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI

/** How much of the frame's width a text that keeps inside it may use. */
export const WRAP_SHARE = 0.9;

export interface WrappedLines {
	lines: string[];
	/** Where each line starts in the text with its own line breaks left out. */
	starts: number[];
	/** Which of the writer's own lines each belongs to. */
	paragraphs: number[];
}

/**
 * Breaks lines that are wider than `maxWidth` at their spaces. A single word
 * that is wider stays whole. Without a `maxWidth`, only the text's own line
 * breaks count.
 */
export function wrapLines({
	content,
	maxWidth,
	measure,
}: {
	content: string;
	maxWidth?: number;
	measure: (line: string) => number;
}): WrappedLines {
	const lines: string[] = [];
	const starts: number[] = [];
	const paragraphs: number[] = [];
	let offset = 0;
	for (const [paragraph, line] of content.split("\n").entries()) {
		if (maxWidth === undefined || maxWidth <= 0 || measure(line) <= maxWidth) {
			lines.push(line);
			starts.push(offset);
		} else {
			let from = 0;
			let to = 0;
			for (const word of line.matchAll(/\S+/g)) {
				const end = word.index + word[0].length;
				if (to > from && measure(line.slice(from, end)) > maxWidth) {
					lines.push(line.slice(from, to));
					starts.push(offset + from);
					from = word.index;
				}
				to = end;
			}
			lines.push(line.slice(from, to));
			starts.push(offset + from);
		}
		while (paragraphs.length < lines.length) paragraphs.push(paragraph);
		offset += line.length;
	}
	return { lines, starts, paragraphs };
}
