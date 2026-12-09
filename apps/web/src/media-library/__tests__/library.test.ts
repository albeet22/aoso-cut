import { describe, expect, test } from "bun:test";
import type { MediaAsset } from "@/media/types";
import type { SceneTracks } from "@/timeline";
import { filterMedia, findMissingMedia, swapMedia, usedMediaIds } from "../library";

const asset = (id: string, type: string, name: string) => ({ id, type, name }) as MediaAsset;
const assets = [asset("v1", "video", "Beach.mp4"), asset("a1", "audio", "Song.mp3"), asset("i1", "image", "Logo.png")];
const tracks = {
	main: { id: "m", type: "video", elements: [{ id: "e1", type: "video", name: "Beach.mp4", mediaId: "v1" }, { id: "e2", type: "video", name: "Old.mp4", mediaId: "gone" }] },
	overlay: [],
	audio: [{ id: "au", type: "audio", elements: [{ id: "e3", type: "audio", name: "Old.mp4", mediaId: "gone" }] }],
} as unknown as SceneTracks;

describe("media library", () => {
	const library = { bins: [{ id: "b", name: "B-roll" }], binOf: { v1: "b" }, favourites: ["a1"] };
	const used = usedMediaIds([{ tracks }]);

	test("search, kinds, bins, favourites, unused", () => {
		const f = (o: Partial<Parameters<typeof filterMedia>[1]>) =>
			filterMedia(assets, { query: "", filter: "all", bin: null, library, used, ...o }).map((a) => a.id);
		expect(f({ query: "song" })).toEqual(["a1"]);
		expect(f({ filter: "image" })).toEqual(["i1"]);
		expect(f({ bin: "b" })).toEqual(["v1"]);
		expect(f({ filter: "favourites" })).toEqual(["a1"]);
		expect(f({ filter: "unused" })).toEqual(["a1", "i1"]);
	});

	test("finds clips whose media is gone and swaps it", () => {
		const missing = findMissingMedia([{ tracks }], assets);
		expect(missing).toEqual([{ mediaId: "gone", name: "Old.mp4", type: "video", clips: 2 }]);
		const fixed = swapMedia(tracks, "gone", "v2");
		expect(findMissingMedia([{ tracks: fixed }], [...assets, asset("v2", "video", "New.mp4")])).toEqual([]);
		expect((fixed.main.elements[0] as unknown as { mediaId: string }).mediaId).toBe("v1");
	});
});
