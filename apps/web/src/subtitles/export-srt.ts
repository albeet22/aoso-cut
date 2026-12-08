// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Writes timeline text clips as an .srt subtitle file. */

export interface SrtCue {
	start: number;
	end: number;
	text: string;
}

function timestamp(seconds: number): string {
	const ms = Math.max(0, Math.round(seconds * 1000));
	const h = Math.floor(ms / 3_600_000);
	const m = Math.floor((ms % 3_600_000) / 60_000);
	const s = Math.floor((ms % 60_000) / 1000);
	const pad = (value: number, size = 2) => String(value).padStart(size, "0");
	return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

export function buildSrt(cues: SrtCue[]): string {
	return cues
		.filter((cue) => cue.text.trim().length > 0 && cue.end > cue.start)
		.sort((a, b) => a.start - b.start)
		.map((cue, index) => `${index + 1}\n${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${cue.text.trim()}\n`)
		.join("\n");
}
