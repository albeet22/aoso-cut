// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { findPreviousAdjacent, findTrackCuts } from "../runtime";

function track(elements: Array<{ id: string; startTime: number; duration: number; type: string; hidden?: boolean }>): TimelineTrack {
	return { id: "t", type: "video", name: "Main", elements } as unknown as TimelineTrack;
}

describe("cuts on a track", () => {
	test("the same cuts as looking clip by clip, on random tracks", () => {
		let seed = 7;
		const rand = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		for (let round = 0; round < 200; round++) {
			const elements = [];
			let at = 0;
			for (let i = 0; i < 12; i++) {
				const duration = Math.round((0.5 + rand() * 3) * TICKS_PER_SECOND);
				const type = rand() < 0.15 ? "audio" : rand() < 0.1 ? "text" : "video";
				elements.push({ id: `e${i}`, type, startTime: at, duration, hidden: rand() < 0.1 });
				// Most clips touch the next one; some leave a gap or overlap.
				const r = rand();
				at += duration + (r < 0.7 ? 0 : r < 0.85 ? Math.round(TICKS_PER_SECOND / 2) : -Math.round(TICKS_PER_SECOND / 4));
			}
			const t = track(elements);
			const slow = (t.elements as TimelineElement[])
				.filter((e) => ["video", "image", "sticker", "graphic"].includes(e.type))
				.map((e) => ({ id: e.id, prev: findPreviousAdjacent({ track: t, element: e })?.id ?? null }))
				.filter((c) => c.prev !== null);
			const fast: Array<{ id: string; prev: string | null }> = findTrackCuts(t).map((c) => ({ id: c.element.id, prev: c.previous.id }));
			expect(fast).toEqual(slow);
		}
	});
});
