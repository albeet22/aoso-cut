// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import {
	collectItems,
	compoundProblem,
	replaceWithCompound,
	restoreCompound,
	selectionRange,
	tracksForRender,
} from "@/compound/tracks";
import type { SceneTracks } from "@/timeline";

const clip = (id: string, start: number, duration: number, type = "video") =>
	({ id, type, name: id, startTime: start, duration, trimStart: 0, trimEnd: 0, params: {}, mediaId: "m" }) as never;

function scene(): SceneTracks {
	return {
		overlay: [{ id: "t1", type: "text", name: "T", hidden: false, elements: [clip("title", 50, 100, "text")] }],
		main: { id: "main", type: "video", name: "M", muted: false, hidden: false, elements: [clip("a", 0, 100), clip("b", 100, 100), clip("c", 200, 100)] },
		audio: [{ id: "au", type: "audio", name: "A", muted: false, elements: [clip("music", 0, 300, "audio")] }],
	} as never;
}

const sel = (...ids: Array<[string, string]>) => ids.map(([trackId, elementId]) => ({ trackId, elementId }));

test("rules for what can be combined", () => {
	const t = scene();
	expect(compoundProblem(t, sel(["main", "a"]))).toBe("Select two or more clips");
	expect(compoundProblem(t, sel(["t1", "title"], ["au", "music"]))).toBe("Include at least one clip from the main track");
	// The title spans 50..150, so b (100..200) is inside the range and must be selected too.
	expect(compoundProblem(t, sel(["main", "a"], ["t1", "title"]))).toBe("Select every main-track clip inside the range");
	expect(compoundProblem(t, sel(["main", "a"], ["main", "b"], ["t1", "title"]))).toBeNull();
});

test("render tracks start at zero and keep only the selection", () => {
	const t = scene();
	const s = sel(["main", "b"], ["main", "c"]);
	const range = selectionRange(t, s)!;
	expect(range).toEqual({ start: 100, end: 300 });
	const r = tracksForRender(t, s, range.start);
	expect(r.main.elements.map((e) => [e.id, Number(e.startTime)])).toEqual([["b", 0], ["c", 100]]);
	expect(r.overlay.length).toBe(0);
	expect(r.audio.length).toBe(0);
});

test("combine then split restores the originals, following a move", () => {
	const t = scene();
	const s = sel(["main", "a"], ["main", "b"], ["t1", "title"]);
	const items = collectItems(t, s);
	const compound = Object.assign({}, clip("comp", 0, 200) as Record<string, unknown>, { compound: { originStart: 0, items } }) as never;
	const combined = replaceWithCompound(t, s, compound);
	expect(combined.main.elements.map((e) => e.id)).toEqual(["comp", "c"]);
	expect(combined.overlay[0].elements.length).toBe(0);
	// Move the compound 10 ticks later, then split.
	const moved = Object.assign({}, compound as unknown as Record<string, unknown>, { startTime: 10 }) as never;
	const withMoved = { ...combined, main: { ...combined.main, elements: [moved, combined.main.elements[1]] } } as SceneTracks;
	const { tracks, leftovers } = restoreCompound(withMoved, moved);
	// b would end at 210, over c (200): it can't go back on the main track.
	expect(tracks.main.elements.map((e) => [e.id, Number(e.startTime)])).toEqual([["a", 10], ["c", 200]]);
	expect(leftovers.map((e) => [e.id, Number(e.startTime)])).toEqual([["b", 110]]);
	expect(tracks.overlay[0].elements.map((e) => [e.id, Number(e.startTime)])).toEqual([["title", 60]]);
});
