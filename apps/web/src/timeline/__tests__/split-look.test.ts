// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { makeRoomAfter } from "@/commands/timeline/element/update-elements";
import { removeRanges, splitElementAt } from "@/smart-cut/ranges";
import type { SceneTracks, TextElement, VideoElement } from "@/timeline";

const clip = (over: Partial<VideoElement> = {}): VideoElement =>
	({
		id: "a",
		type: "video",
		mediaId: "m",
		name: "clip",
		startTime: 0,
		duration: 1000,
		trimStart: 0,
		trimEnd: 0,
		sourceDuration: 1000,
		params: { "audio.fadeIn": 1, "audio.fadeOut": 2 },
		transitionIn: { type: "fade", duration: 1 },
		motion: { in: { type: "zoom-in" }, out: { type: "zoom-out" }, loop: { type: "float" } },
		...over,
	}) as unknown as VideoElement;

const scene = (elements: VideoElement[]): SceneTracks =>
	({ overlay: [], audio: [], main: { id: "main", type: "video", name: "", muted: false, hidden: false, elements } }) as unknown as SceneTracks;

describe("cutting a clip", () => {
	test("start effects stay on the first half, end effects on the second", () => {
		const [left, right] = splitElementAt(clip(), 400) ?? [];
		expect(left?.transitionIn).toBeTruthy();
		expect(left?.motion).toEqual({ in: { type: "zoom-in" }, loop: { type: "float" } });
		expect(left?.params["audio.fadeIn"]).toBe(1);
		expect(left?.params["audio.fadeOut"]).toBe(0);
		expect(right?.transitionIn).toBeUndefined();
		expect(right?.motion).toEqual({ out: { type: "zoom-out" }, loop: { type: "float" } });
		expect(right?.params["audio.fadeIn"]).toBe(0);
		expect(right?.params["audio.fadeOut"]).toBe(2);
	});

	test("letters don't fly in again on the second half", () => {
		const text = {
			...clip(),
			type: "text",
			letterAnim: { style: "pop", speed: 1, out: true },
			textReveal: { type: "typewriter" },
		} as unknown as TextElement;
		const [left, right] = splitElementAt(text, 400) ?? [];
		expect(left?.letterAnim).toEqual({ style: "pop", speed: 1, out: false });
		expect(right?.letterAnim).toEqual({ style: "pop", speed: 1, out: true, noIn: true });
		expect(right?.textReveal).toBeUndefined();
	});

	test("removing silences animates once, at the real start and end", () => {
		const { tracks } = removeRanges(scene([clip()]), "main", "a", [[0, 100], [300, 400], [900, 1000]]);
		const pieces = tracks.main.elements;
		expect(pieces).toHaveLength(2);
		expect(pieces[0].motion?.in).toBeTruthy();
		expect(pieces[0].motion?.out).toBeUndefined();
		expect(pieces[1].motion?.in).toBeUndefined();
		expect(pieces[1].motion?.out).toBeTruthy();
		expect(pieces[0].transitionIn).toBeTruthy();
	});

	test("a clip that got longer pushes the ones after it", () => {
		const longer = clip({ duration: 1500 as never });
		const tracks = scene([longer, clip({ id: "b", startTime: 1200 as never }), clip({ id: "c", startTime: 2500 as never })]);
		const next = makeRoomAfter({ tracks, trackId: "main", element: longer });
		expect(next.main.elements.map((e) => e.startTime as number)).toEqual([0, 1500, 2800]);
	});
});
