// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import {
	mirrorSpan,
	restoredTrims,
	reverseChannels,
	reverseWindows,
} from "@/speed/reverse";

describe("reverse helpers", () => {
	test("windows cover the span from the end back to the start, without gaps", () => {
		const windows = reverseWindows({ start: 2, end: 5, windowSeconds: 1.25 });
		expect(windows[0].end).toBe(5);
		expect(windows.at(-1)?.start).toBe(2);
		for (let i = 1; i < windows.length; i++) {
			expect(windows[i].end).toBeCloseTo(windows[i - 1].start, 9);
		}
	});

	test("frames are mirrored so the last frame comes first", () => {
		expect(mirrorSpan({ timestamp: 4.9, duration: 0.1, start: 2, end: 5 })).toEqual({
			timestamp: expect.closeTo(0, 9),
			duration: expect.closeTo(0.1, 9),
		});
		const first = mirrorSpan({ timestamp: 1.95, duration: 0.1, start: 2, end: 5 });
		expect(first?.timestamp).toBeCloseTo(2.95, 9);
		expect(first?.duration).toBeCloseTo(0.05, 9);
		expect(mirrorSpan({ timestamp: 5, duration: 0.1, start: 2, end: 5 })).toBeNull();
	});

	test("audio samples come out in reverse order", () => {
		const [left] = reverseChannels({
			chunks: [{ timestamp: 0, data: [new Float32Array([1, 2, 3, 4])] }],
			start: 0,
			end: 4,
			sampleRate: 1,
			channels: 1,
		});
		expect(Array.from(left)).toEqual([4, 3, 2, 1]);
	});

	test("undoing reverse on a trimmed half points back at the same footage", () => {
		// Original clip showed source 10..30 (trimStart 10, trimEnd 70 of 100).
		// After reversing, the user kept reversed 5..15 (trimStart 5, trimEnd 5),
		// which is source 15..25 played backwards.
		const restored = restoredTrims({
			reversedFrom: { trimStart: 10, trimEnd: 70 },
			trimStart: 5,
			trimEnd: 5,
		});
		expect(restored).toEqual({ trimStart: 15, trimEnd: 75 });
	});
});
