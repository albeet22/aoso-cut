// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { insertIntoMain, insertionPoint, settleMainTrack, vacatedSpans, withoutCollisions } from "@/timeline/magnet";
import { TICKS_PER_SECOND as S } from "@/wasm";

const el = (id: string, start: number, length: number, type = "video", name = id): TimelineElement =>
	({ id, type, name, startTime: start * S, duration: length * S, trimStart: 0, trimEnd: 0, params: {} }) as unknown as TimelineElement;
const scene = (main: TimelineElement[], text: TimelineElement[] = [], audio: TimelineElement[] = []): SceneTracks =>
	({
		main: { id: "main", type: "video", elements: main },
		overlay: text.length ? [{ id: "text", type: "text", elements: text }] : [],
		audio: audio.length ? [{ id: "audio", type: "audio", elements: audio }] : [],
	}) as unknown as SceneTracks;
const layout = (elements: TimelineElement[]) => Object.fromEntries(elements.map((e) => [e.id, e.startTime / S]));
const others = (tracks: SceneTracks) => layout([...tracks.overlay, ...tracks.audio].flatMap((t) => t.elements as TimelineElement[]));

const ABC = () => [el("a", 0, 10), el("b", 10, 5), el("c", 15, 10)];

describe("magnetic main track", () => {
	test("a clip dropped between others goes in there, and titles travel with their clips", () => {
		const tracks = scene(ABC(), [el("ta", 1, 2, "text"), el("tb", 11, 2, "text"), el("tc", 16, 3, "text")], [el("song", 0, 25, "audio")]);
		// c dropped on the first half of a: order c a b
		const next = insertIntoMain({ tracks, time: 2 * S, movingIds: ["c"] });
		expect(layout(next.main.elements as TimelineElement[])).toEqual({ c: 0, a: 10, b: 20 });
		expect(others(next)).toEqual({ ta: 11, tb: 21, tc: 1, song: 0 });
	});

	test("the marker shows the nearest cut", () => {
		const { main } = scene(ABC());
		expect(insertionPoint({ main, time: 4 * S })).toEqual({ index: 0, time: 0 });
		expect(insertionPoint({ main, time: 6 * S })).toEqual({ index: 1, time: 10 * S });
		expect(insertionPoint({ main, time: 99 * S })).toEqual({ index: 3, time: 25 * S });
	});

	test("a new clip pushes the later ones and what lies over them", () => {
		const tracks = scene(ABC(), [el("title", 0, 25, "text"), el("tc", 16, 3, "text")]);
		const next = insertIntoMain({ tracks, time: 10 * S, added: [el("new", 0, 4)] });
		expect(layout(next.main.elements as TimelineElement[])).toEqual({ a: 0, new: 10, b: 14, c: 19 });
		// The title over everything stays; the one on c moves with it.
		expect(others(next)).toEqual({ title: 0, tc: 20 });
	});

	test("deleting closes the gap; captions of the deleted part go, others follow", () => {
		const before = scene(ABC(), [
			el("cap1", 1, 2, "text", "Caption 1"),
			el("cap2", 11, 2, "text", "Caption 2"),
			el("cap3", 16, 2, "text", "Caption 3"),
		]);
		const after = { ...before, main: { ...before.main, elements: [ABC()[0], ABC()[2]] } } as SceneTracks;
		const next = settleMainTrack({ before, after });
		expect(layout(next.main.elements as TimelineElement[])).toEqual({ a: 0, c: 10 });
		expect(others(next)).toEqual({ cap1: 1, cap3: 11 });
	});

	test("a gap that was already there stays", () => {
		const main = [el("a", 0, 5), el("b", 20, 5), el("c", 25, 5)];
		const before = scene(main);
		const after = scene([main[0], main[2]]);
		expect(layout(settleMainTrack({ before, after }).main.elements as TimelineElement[])).toEqual({ a: 0, c: 20 });
	});

	test("trimming a start keeps the titles on their pictures", () => {
		const before = scene(ABC(), [el("tb", 13, 1, "text")]);
		const trimmed = { ...el("b", 12, 3), trimStart: 2 * S } as TimelineElement;
		const after = { ...before, main: { ...before.main, elements: [ABC()[0], trimmed, ABC()[2]] } } as SceneTracks;
		const next = settleMainTrack({ before, after });
		expect(layout(next.main.elements as TimelineElement[])).toEqual({ a: 0, b: 10, c: 13 });
		expect(others(next)).toEqual({ tb: 11 });
	});

	test("speeding a clip up keeps every caption on its words", () => {
		const cap = (n: number, start: number) => el(`c${n}`, start, 1, "text", `Caption ${n}`);
		const before = scene([{ ...el("a", 0, 10), mediaId: "m" } as TimelineElement, { ...el("b", 10, 5), mediaId: "n" } as TimelineElement], [cap(1, 2), cap(2, 8), cap(3, 12)]);
		const fast = { ...(before.main.elements[0] as TimelineElement), duration: 5 * S, retime: { rate: 2 } } as TimelineElement;
		const after = { ...before, main: { ...before.main, elements: [fast, before.main.elements[1]] } } as SceneTracks;
		const next = settleMainTrack({ before, after });
		expect(layout(next.main.elements as TimelineElement[])).toEqual({ a: 0, b: 5 });
		expect(others(next)).toEqual({ c1: 1, c2: 4, c3: 7 });
	});

	test("a freeze frame in the middle moves what comes after it, in the same clip too", () => {
		const before = scene([{ ...el("a", 0, 10), mediaId: "m" } as TimelineElement], [el("t1", 2, 1, "text"), el("t2", 6, 1, "text")]);
		const after = scene(
			[
				{ ...el("a", 0, 5), mediaId: "m", trimEnd: 5 * S } as TimelineElement,
				{ ...el("still", 5, 3, "image"), mediaId: "pic" } as TimelineElement,
				{ ...el("a2", 8, 5), mediaId: "m", trimStart: 5 * S } as TimelineElement,
			],
		);
		expect(others(settleMainTrack({ before, after: { ...after, overlay: before.overlay } }))).toEqual({ t1: 2, t2: 9 });
	});

	test("nothing changes for edits off the main track", () => {
		const before = scene(ABC(), [el("t", 1, 2, "text")]);
		const after = { ...before, overlay: [] };
		expect(settleMainTrack({ before, after })).toBe(after);
	});

	test("clips that would collide get a row of their own", () => {
		const rows = withoutCollisions([el("x", 0, 5), el("y", 3, 5), el("z", 8, 1)]);
		expect(rows.map((row) => row.map((e) => e.id))).toEqual([["x", "z"], ["y"]]);
		expect(vacatedSpans([{ start: 0, end: 10 }], [{ start: 2, end: 4 }])).toEqual([{ start: 0, end: 2 }, { start: 4, end: 10 }]);
	});
});
