import { describe, expect, test } from "bun:test";
import { getMotionPreset } from "@/motion/definitions";
import { boxLayerParams, textLayerParams } from "../apply";
import { TITLES, type TitleTextLayer } from "../definitions";
import { placeTitle } from "../place";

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

	test("on tall and square frames every text stays in the frame and in its box", () => {
		// About what a condensed bold face takes.
		const widthOf = (layer: TitleTextLayer) => layer.content.length * (layer.size / 90) * 1080 * 0.5;
		for (const canvas of [{ width: 1080, height: 1920 }, { width: 1080, height: 1080 }, { width: 1080, height: 1350 }, { width: 1440, height: 1080 }]) {
			for (const title of TITLES) {
				const placed = placeTitle({ layers: title.layers, canvas, widthOf });
				expect(placed).toHaveLength(title.layers.length);
				placed.forEach((layer, i) => {
					const before = title.layers[i];
					if (layer.kind !== "text" || before.kind !== "text") return;
					const width = (widthOf(before) / before.size) * layer.size * (canvas.height / 1080);
					const x = layer.x * canvas.width;
					expect([title.id, Math.abs(x) + width / 2 <= canvas.width / 2 + 1]).toEqual([title.id, true]);
					expect(Math.abs(layer.y)).toBeLessThan(0.5);
				});
			}
		}
	});

	test("a wide frame keeps the design as it is", () => {
		const { layers } = TITLES[0];
		expect(placeTitle({ layers, canvas: { width: 3840, height: 2160 }, widthOf: () => 100 })).toBe(layers);
	});
});
