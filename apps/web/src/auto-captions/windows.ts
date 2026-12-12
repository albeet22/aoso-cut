// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Whisper hears 30 seconds at a time, so long sound is cut into windows,
 * each ending in the quietest moment near its end so words aren't cut in half.
 * Silent windows are skipped (Whisper invents words in silence).
 */

export interface AudioWindow {
	start: number;
	end: number;
}

const MAX_SECONDS = 29.5;
const SEARCH_FROM_SECONDS = 22;
const FRAME_SECONDS = 0.05;
/** RMS below this is treated as silence (about -46 dB). */
export const SILENCE_RMS = 0.005;

function rms(samples: Float32Array, from: number, to: number): number {
	let sum = 0;
	const end = Math.min(to, samples.length);
	for (let i = from; i < end; i++) sum += samples[i] * samples[i];
	return Math.sqrt(sum / Math.max(1, end - from));
}

export function planWindows(samples: Float32Array, rate: number): AudioWindow[] {
	const windows: AudioWindow[] = [];
	const frame = Math.max(1, Math.round(FRAME_SECONDS * rate));
	let start = 0;
	while (start < samples.length) {
		let end = Math.min(samples.length, start + Math.round(MAX_SECONDS * rate));
		if (end < samples.length) {
			// Quietest frame between 22 s and 29.5 s.
			let best = end;
			let bestLevel = Number.POSITIVE_INFINITY;
			for (let at = start + Math.round(SEARCH_FROM_SECONDS * rate); at + frame <= end; at += frame) {
				const level = rms(samples, at, at + frame);
				if (level < bestLevel) {
					bestLevel = level;
					best = at + Math.round(frame / 2);
				}
			}
			end = best;
		}
		if (rms(samples, start, end) >= SILENCE_RMS) windows.push({ start, end });
		start = end;
	}
	return windows;
}
