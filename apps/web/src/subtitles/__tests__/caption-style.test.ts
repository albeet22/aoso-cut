import { describe, expect, test } from "bun:test";
import { CAPTION_MOTION_SECONDS, captionParams, captionPatch } from "@/subtitles/caption-style";
import { TEXT_PRESETS } from "@/text/presets";
import type { TextElement } from "@/timeline";

const caption = {
	id: "c1",
	type: "text",
	name: "Caption 1",
	params: { content: "مرحبا بكم", fontFamily: "Arial", fontSize: 5, color: "#ffffff", "transform.positionY": 300 },
	motion: { loop: { type: "loop-pulse", speed: 1 } },
} as unknown as TextElement;

describe("caption style", () => {
	test("a text style changes the look but keeps words, size and place", () => {
		const preset = TEXT_PRESETS.find((p) => p.group === "neon") ?? TEXT_PRESETS[0];
		const params = captionPatch({ presetId: preset.id }, caption).params as Record<string, unknown>;
		expect(params.content).toBe("مرحبا بكم");
		expect(params.fontSize).toBe(5);
		expect(params["transform.positionY"]).toBe(300);
		expect(params.fontFamily).toBe(preset.params.fontFamily ?? "Arial");
	});

	test("a chosen font and colour win over the text style", () => {
		const params = captionParams({ presetId: TEXT_PRESETS[0].id, fontFamily: "Cairo", color: "#ffd400" });
		expect(params.fontFamily).toBe("Cairo");
		expect(params.color).toBe("#ffd400");
	});

	test("animations are short, and only the parts that were set change", () => {
		const patch = captionPatch({ motionIn: "in-pop" }, caption);
		expect(patch.motion?.in).toEqual({ type: "in-pop", duration: CAPTION_MOTION_SECONDS });
		expect(patch.motion?.loop?.type).toBe("loop-pulse");
		expect(captionPatch({ motionLoop: null }, caption).motion).toBeUndefined();
	});

	test("letters replace the word-by-word reveal and the other way round", () => {
		expect(captionPatch({ letters: { style: "pop", speed: 1.5 } }, caption)).toMatchObject({ letterAnim: { style: "pop" }, textReveal: undefined });
		expect(captionPatch({ reveal: { type: "karaoke", color: "#ff0" }, letters: null }, caption)).toMatchObject({ letterAnim: undefined });
		expect(captionPatch({ reveal: { type: "words" } }, caption).textReveal).toEqual({ type: "words" });
	});
});
