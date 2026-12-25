import { describe, expect, test } from "bun:test";
import { type LookPart, lookPatch, sharedParts } from "@/look/look";
import type { TimelineElement } from "@/timeline";

const clip = (type: string, params: object = {}, more: object = {}) =>
	({ id: type, type, name: type, startTime: 0, duration: 100, trimStart: 0, trimEnd: 0, params, ...more }) as unknown as TimelineElement;
const only = (...parts: LookPart[]) => new Set(parts);
const keys = { keys: [{ id: "k", time: 0, value: 1, segmentToNext: "linear", tangentMode: "flat" }] };

describe("copying a look", () => {
	test("offers only what both clips have", () => {
		expect(sharedParts(clip("text"), [clip("video")]).map((part) => part.id)).toEqual(["effects", "animation", "blend", "place"]);
		expect(sharedParts(clip("audio"), [clip("video"), clip("text")]).map((part) => part.id)).toEqual(["sound"]);
	});

	test("takes the chosen parts and leaves the rest", () => {
		const from = clip("video", { opacity: 0.5, "transform.positionX": 90, volume: -6 }, { colorFilter: { preset: "noir" }, animations: { opacity: keys, "filter.hue": keys, volume: keys } });
		const to = clip("video", { opacity: 1, "transform.positionX": 5, volume: 0 }, { animations: { "transform.positionX": keys } });
		const patch = lookPatch({ from, to, parts: only("color", "blend") });
		expect(patch.colorFilter).toMatchObject({ preset: "noir" });
		expect(patch.params).toEqual({ opacity: 0.5, "transform.positionX": 5, volume: 0 });
		expect(Object.keys(patch.animations ?? {}).sort()).toEqual(["filter.hue", "opacity", "transform.positionX"]);
	});

	test("a plain clip's look takes away what the other had", () => {
		const styled = clip("video", {}, { videoFx: [{ id: "f", type: "glitch", amount: 1, enabled: true }], animations: { "fx.f.amount": keys } });
		const patch = lookPatch({ from: clip("video"), to: styled, parts: only("effects") });
		expect("videoFx" in patch && patch.videoFx === undefined).toBe(true);
		expect(patch.animations).toBeUndefined();
	});

	test("a text keeps its words and its place", () => {
		const from = clip("text", { content: "Old", fontSize: 40, color: "#f00", "glow.enabled": true, "transform.positionY": 300, opacity: 0.4 });
		const to = clip("text", { content: "New", fontSize: 10, "stroke.width": 9, "transform.positionY": 0, opacity: 1 });
		expect(lookPatch({ from, to, parts: only("text") }).params).toEqual({
			content: "New",
			fontSize: 40,
			color: "#f00",
			"glow.enabled": true,
			"transform.positionY": 0,
			opacity: 1,
		});
	});

	test("nothing is shared between the two clips afterwards", () => {
		const from = clip("video", {}, { masks: [{ id: "m", type: "ellipse", params: { width: 1 } }] });
		const patch = lookPatch({ from, to: clip("video"), parts: only("mask") }) as { masks?: unknown[] };
		expect(patch.masks).toEqual((from as { masks?: unknown[] }).masks);
		expect(patch.masks?.[0]).not.toBe((from as { masks?: unknown[] }).masks?.[0]);
	});
});
