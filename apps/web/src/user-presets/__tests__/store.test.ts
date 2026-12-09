import { describe, expect, test } from "bun:test";
import { effectsFromSet, makeTextStyle, textStyleFromParams } from "../store";

describe("user presets", () => {
	test("a text style keeps the look, not the words or place", () => {
		const style = textStyleFromParams({ content: "Hi", fontSize: 12, color: "#fff", "transform.positionX": 40, "stroke.width": 3, opacity: 0.5 });
		expect(style).toEqual({ fontSize: 12, color: "#fff", "stroke.width": 3 });
		const preset = makeTextStyle({ params: { content: "Big sale today\nsecond", fontSize: 9 } });
		expect(preset.name).toBe("Big sale today");
		expect(preset.sample).toBe("Big sale today");
	});

	test("effect sets give new ids each time", () => {
		let n = 0;
		const fx = effectsFromSet({ id: "s", name: "Look", fx: [{ type: "film-grain", amount: 0.5, enabled: true }] }, () => `x${n++}`);
		expect(fx).toEqual([{ id: "x0", type: "film-grain", amount: 0.5, enabled: true }]);
	});
});
