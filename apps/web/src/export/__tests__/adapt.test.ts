import { describe, expect, test } from "bun:test";
import type { TimelineElement } from "@/timeline";
import { adaptElement, coverRatio } from "../adapt";

const landscape = { width: 1920, height: 1080 };
const portrait = { width: 1080, height: 1920 };

function el(type: string, params: Record<string, number>, extra: object = {}): TimelineElement {
	return { id: "e", type, name: "x", startTime: 0, duration: 1, trimStart: 0, trimEnd: 0, params, ...extra } as unknown as TimelineElement;
}

describe("batch export adapt", () => {
	test("a filling landscape video still fills a vertical frame", () => {
		const source = { width: 1920, height: 1080 };
		const video = el("video", { "transform.scaleX": 1, "transform.scaleY": 1, "transform.positionX": 0, "transform.positionY": 0 });
		const out = adaptElement(video, { from: landscape, to: portrait, mode: "fill", isMain: true, source });
		expect(out.params["transform.scaleX"]).toBeCloseTo(coverRatio(portrait, source), 6);
		const fit = adaptElement(video, { from: landscape, to: portrait, mode: "fit", isMain: true, source });
		expect(fit.params["transform.scaleX"]).toBe(1);
	});

	test("texts keep their relative place and fit the narrow frame", () => {
		const text = el("text", { "transform.scaleX": 1, "transform.scaleY": 1, "transform.positionX": 480, "transform.positionY": 270 });
		const out = adaptElement(text, { from: landscape, to: portrait, mode: "fill", isMain: false });
		expect(out.params["transform.positionX"]).toBeCloseTo(270, 6);
		expect(out.params["transform.positionY"]).toBeCloseTo(480, 6);
		// Font grows with height (×16/9); width shrinks to 9/16 → net scale (9/16)/(16/9).
		expect(out.params["transform.scaleX"]).toBeCloseTo((1080 / 1920) / (1920 / 1080), 6);
	});

	test("keyframes move with the frame", () => {
		const sticker = el(
			"sticker",
			{ "transform.positionX": 100, "transform.scaleX": 1, "transform.scaleY": 1 },
			{ animations: { "transform.positionX": { keys: [{ id: "k", time: 0, value: 100, segmentToNext: "linear", tangentMode: "auto" }] } } },
		);
		const out = adaptElement(sticker, { from: landscape, to: portrait, mode: "fill", isMain: false });
		const keys = (out.animations?.["transform.positionX"] as { keys: Array<{ value: number }> }).keys;
		expect(keys[0].value).toBeCloseTo(100 * (1080 / 1920), 6);
	});

	test("audio is left alone", () => {
		const audio = el("audio", {});
		expect(adaptElement(audio, { from: landscape, to: portrait, mode: "fill", isMain: false })).toBe(audio);
	});
});
