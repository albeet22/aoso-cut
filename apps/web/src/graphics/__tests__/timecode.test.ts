import { describe, expect, test } from "bun:test";
import type { SceneTracks } from "@/timeline";
import { addReviewOverlays } from "@/export/review";
import { formatTimecode } from "../definitions/timecode";

describe("review copy", () => {
	test("timecode", () => {
		expect(formatTimecode(0, 30)).toBe("00:00:00:00");
		expect(formatTimecode(61.5, 30)).toBe("00:01:01:15");
		expect(formatTimecode(3600 + 1 / 25, 25)).toBe("01:00:00:01");
	});

	test("overlays go on top only when asked", () => {
		const tracks = { main: { id: "m", elements: [] }, overlay: [{ id: "o", elements: [] }], audio: [] } as unknown as SceneTracks;
		const opts = { duration: 1000, canvas: { width: 1920, height: 1080 }, fps: 30 };
		expect(addReviewOverlays(tracks, { ...opts, review: { watermark: " ", timecode: false } })).toBe(tracks);
		const out = addReviewOverlays(tracks, { ...opts, review: { watermark: "DRAFT", timecode: true } });
		expect(out.overlay.map((t) => t.type as string | undefined)).toEqual(["graphic", "text", undefined]);
		expect((out.overlay[1].elements[0] as unknown as { params: { content: string } }).params.content).toBe("DRAFT");
	});
});
