import { describe, expect, test } from "bun:test";
import type { SceneTracks } from "@/timeline";
import { buildEdl, buildFcpxml, edlTimecode, stemTracks } from "../interchange";

const T = 1000;
const s = { title: "My film", fps: { numerator: 30, denominator: 1 }, width: 1920, height: 1080, ticksPerSecond: T };
const assets = [
	{ id: "v", name: "beach.mp4", type: "video" as const, duration: 20, hasAudio: true },
	{ id: "m", name: "song & co.mp3", type: "audio" as const, duration: 60 },
];
const el = (id: string, mediaId: string, start: number, duration: number, trimStart: number) => ({
	id,
	mediaId,
	name: id,
	type: mediaId === "m" ? "audio" : "video",
	startTime: start * T,
	duration: duration * T,
	trimStart: trimStart * T,
	trimEnd: 0,
	params: {},
});
const tracks = {
	main: { id: "main", name: "Main", type: "video", elements: [el("a", "v", 0, 2, 1), el("b", "v", 3, 1, 5)] },
	overlay: [],
	audio: [{ id: "au", name: "Music", type: "audio", elements: [el("c", "m", 0.5, 4, 0)] }],
} as unknown as SceneTracks;

describe("interchange", () => {
	test("timecode", () => {
		expect(edlTimecode(30 * 61 + 7, 30)).toBe("00:01:01:07");
	});

	test("EDL lists each cut with source and record times", () => {
		const edl = buildEdl(tracks, assets, s);
		expect(edl).toContain("001  BEACH    AA/V  C        00:00:01:00 00:00:03:00 00:00:00:00 00:00:02:00");
		expect(edl).toContain("002  BEACH    AA/V  C        00:00:05:00 00:00:06:00 00:00:03:00 00:00:04:00");
		expect(edl).toContain("* FROM CLIP NAME: song & co.mp3");
	});

	test("FCPXML has a gap, connected audio and escaped names", () => {
		const xml = buildFcpxml(tracks, assets, s);
		expect(xml).toContain('<gap name="Gap" offset="60/30s"');
		expect(xml).toContain('lane="-1"');
		expect(xml).toContain("song &amp; co.mp3");
		expect((xml.match(/<asset-clip /g) ?? []).length).toBe(3);
		expect((xml.match(/<asset-clip /g) ?? []).length).toBe((xml.match(/<\/asset-clip>/g) ?? []).length);
		// The music starts 0.5s into the first clip, whose source starts at 1s.
		expect(xml).toContain('offset="45/30s"');
	});

	test("one stem per sounding track", () => {
		const stems = stemTracks(tracks);
		expect(stems.map((x) => x.name)).toEqual(["Main", "Music"]);
		expect(stems[1].tracks.main.elements.length).toBe(0);
		expect(stems[1].tracks.audio[0].elements.length).toBe(1);
	});
});
