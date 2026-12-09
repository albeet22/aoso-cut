import { describe, expect, test } from "bun:test";
import type { SceneTracks } from "@/timeline";
import { trackMixGain, withTrackMix } from "../track-mix";

const track = (id: string, type: string, extra: object = {}) => ({ id, type, name: id, muted: false, hidden: false, elements: [{ id: `${id}-e`, type: type === "audio" ? "audio" : "video" }], ...extra });

describe("track mix", () => {
	test("neutral mixer leaves tracks untouched", () => {
		const tracks = { main: track("m", "video"), overlay: [], audio: [track("a", "audio")] } as unknown as SceneTracks;
		expect(withTrackMix(tracks)).toBe(tracks);
	});

	test("volume and solo set each clip's mix gain", () => {
		const tracks = {
			main: track("m", "video", { volume: 0.5 }),
			overlay: [],
			audio: [track("a", "audio", { solo: true }), track("b", "audio")],
		} as unknown as SceneTracks;
		const mixed = withTrackMix(tracks);
		const gain = (t: { elements: unknown[] }) => (t.elements[0] as { mixGain?: number }).mixGain;
		expect(gain(mixed.main)).toBe(0);
		expect(gain(mixed.audio[0])).toBeUndefined();
		expect(gain(mixed.audio[1])).toBe(0);
		expect(trackMixGain(track("x", "audio", { volume: 3 }) as never, false)).toBe(2);
		expect(trackMixGain(track("t", "text") as never, true)).toBe(1);
	});
});
