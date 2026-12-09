import { describe, expect, test } from "bun:test";
import type { SceneTracks } from "@/timeline";
import { buildMulticamTracks, programSegments, trimmedCopy } from "../program";

const video = (id: string, startTime: number, duration: number, trimStart = 0) =>
	({ id, type: "video", name: id, mediaId: `m-${id}`, startTime, duration, trimStart, trimEnd: 0, params: {} }) as never;

describe("multicam", () => {
	test("segments from switches", () => {
		const segs = programSegments(
			[
				{ time: 30, angle: 1 },
				{ time: 10, angle: 0 },
				{ time: 10, angle: 2 },
				{ time: 50, angle: 1 },
			],
			{ start: 0, end: 100 },
		);
		expect(segs).toEqual([
			{ start: 0, end: 10, angle: 0 },
			{ start: 10, end: 30, angle: 2 },
			{ start: 30, end: 100, angle: 1 },
		]);
	});

	test("trimmed copies keep the right source time", () => {
		const copy = trimmedCopy(video("a", 100, 400, 50), 200, 300, "c");
		expect(copy).toMatchObject({ id: "c", startTime: 200, duration: 100, trimStart: 150, trimEnd: 200, isSourceAudioEnabled: false });
		expect(trimmedCopy(video("a", 100, 400), 600, 700, "x")).toBeNull();
	});

	test("builds a program track over hidden originals", () => {
		const tracks = {
			main: { id: "main", type: "video", name: "Main", elements: [video("a", 0, 1000)], muted: false, hidden: false },
			overlay: [{ id: "o1", type: "video", name: "V2", elements: [video("b", 0, 1000)], muted: false, hidden: false }],
			audio: [],
		} as unknown as SceneTracks;
		let n = 0;
		const out = buildMulticamTracks({
			tracks,
			angleIds: ["a", "b"],
			cuts: [{ time: 400, angle: 1 }],
			soundFrom: 0,
			newId: () => `id${n++}`,
		});
		const program = out.overlay[0];
		expect(program.name).toBe("Multicam");
		expect(program.elements.map((e) => [Number(e.startTime), Number(e.duration), (e as { mediaId: string }).mediaId] as unknown[])).toEqual([
			[0, 400, "m-a"],
			[400, 600, "m-b"],
		]);
		expect(out.main.elements[0]).toMatchObject({ hidden: true, isSourceAudioEnabled: true });
		expect(out.overlay[1].elements[0]).toMatchObject({ hidden: true, isSourceAudioEnabled: false });
	});
});
