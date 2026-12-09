import { describe, expect, test } from "bun:test";
import { getMotionPreset } from "@/motion/definitions";
import { boxLayerParams, textLayerParams } from "../apply";
import { TITLES } from "../definitions";

describe("titles", () => {
	test("every title uses real animations and stays on screen", () => {
		const ids = new Set<string>();
		for (const title of TITLES) {
			expect(ids.has(title.id)).toBe(false);
			ids.add(title.id);
			for (const layer of title.layers) {
				for (const slot of [layer.motion?.in, layer.motion?.out, layer.motion?.loop]) {
					if (slot) expect(getMotionPreset(slot.type)).not.toBeNull();
				}
				expect((layer.start ?? 0) + (layer.seconds ?? 0)).toBeLessThanOrEqual(title.seconds + 1e-9);
				expect(Math.abs(layer.x)).toBeLessThanOrEqual(0.5);
				expect(Math.abs(layer.y)).toBeLessThanOrEqual(0.5);
			}
		}
	});

	test("boxes size to canvas fractions", () => {
		const canvas = { width: 1920, height: 1080 };
		const p = boxLayerParams({ kind: "box", x: -0.25, y: 0.3, w: 0.5, h: 0.1, fill: "#fff", radius: 0 }, canvas);
		// Square graphic at scale 1 = 1080px; half the width is 960px.
		expect(p["transform.scaleX"]).toBeCloseTo(960 / 1080, 6);
		expect(p["transform.scaleY"]).toBeCloseTo(0.1, 6);
		expect(p["transform.positionX"]).toBe(-480);
		expect(p["transform.positionY"]).toBe(324);
		expect(p.cornerRadius).toBe(0);
		// A pill: radius larger than half the height is capped at fully round.
		const pill = boxLayerParams({ kind: "box", x: 0, y: 0, w: 0.2, h: 0.05, fill: "#fff", radius: 500 }, canvas);
		expect(pill.cornerRadius).toBe(50);
	});

	test("text layers place and style", () => {
		const p = textLayerParams({ kind: "text", x: 0.1, y: -0.2, content: "Hi", size: 5, color: "#123456", bold: true, glow: "#00ffff" }, { width: 1080, height: 1920 });
		expect(p["transform.positionX"]).toBe(108);
		expect(p["transform.positionY"]).toBe(-384);
		expect(p.fontWeight).toBe("bold");
		expect(p["shadow.enabled"]).toBe(true);
		expect(p["shadow.color"]).toBe("#00ffff");
	});
});
