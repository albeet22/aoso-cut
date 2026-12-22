import { describe, expect, test } from "bun:test";
import { hasKeyframesForPath, resolveAnimationPathValueAtTime } from "@/animation";
import { keyframesAt, negatedPatch, numberAt, valuesPatch } from "@/timeline/clip-values";
import type { VideoElement } from "@/timeline";
import { mediaTime } from "@/wasm";

const at = (ticks: number) => mediaTime({ ticks });
const clip = (params: Record<string, number | string | boolean> = {}, animations?: VideoElement["animations"]) =>
	({ type: "video", params, animations }) as unknown as VideoElement;

/** A clip whose size grows from 1 to 2 between two moments. */
const growing = () => {
	let moving = clip({ "transform.scaleX": 1, "transform.scaleY": 1 });
	for (const [time, value] of [[0, 1], [1000, 2]] as const) {
		const patch = {
			"transform.scaleX": value,
			"transform.scaleY": value,
		};
		for (const [name, wanted] of Object.entries(patch)) {
			const keys = moving.animations?.[name] as { keys: unknown[] } | undefined;
			moving = clip(moving.params as never, {
				...moving.animations,
				[name]: {
					keys: [
						...(keys?.keys ?? []),
						{ id: `${name}${time}`, time: at(time), value: wanted, segmentToNext: "linear", tangentMode: "auto" },
					],
				},
			} as never);
		}
	}
	return moving;
};

describe("several values of a clip at once", () => {
	test("a value without keyframes is simply set, and the others are kept", () => {
		const patch = valuesPatch({
			clip: clip({ volume: -6, muted: true, "transform.positionX": 4 }),
			values: { "transform.positionX": 10.4, "transform.positionY": -20 },
			localTime: at(0),
			isPlayheadInside: true,
		});
		expect(patch.params).toEqual({ volume: -6, muted: true, "transform.positionX": 10, "transform.positionY": -20 });
		expect(patch.animations).toBeUndefined();
	});

	test("width and height both get a keyframe here when the size moves", () => {
		const moving = growing();
		const patch = valuesPatch({
			clip: moving,
			values: { "transform.scaleX": 5, "transform.scaleY": 5 },
			localTime: at(500),
			isPlayheadInside: true,
		});
		const next = clip(patch.params as never, patch.animations);
		expect(numberAt(next, "transform.scaleX", 500)).toBe(5);
		expect(numberAt(next, "transform.scaleY", 500)).toBe(5);
		expect(numberAt(next, "transform.scaleX", 0)).toBe(1);
		expect(numberAt(next, "transform.scaleY", 1000)).toBe(2);
		expect(keyframesAt(next, ["transform.scaleX", "transform.scaleY"], at(500))).toHaveLength(2);
		expect(keyframesAt(moving, ["transform.scaleX", "transform.scaleY"], at(500))).toHaveLength(0);
	});

	test("a mirrored size is allowed, one beyond the limits is not", () => {
		const set = (value: number) =>
			valuesPatch({ clip: clip(), values: { "transform.scaleX": value }, localTime: at(0), isPlayheadInside: true }).params?.[
				"transform.scaleX"
			];
		expect(set(-1.5)).toBe(-1.5);
		expect(set(-99999)).toBe(-1000);
	});

	test("mirroring turns the clip round for its whole length, and back again", () => {
		expect(negatedPatch(clip(), "transform.scaleX").params).toEqual({ "transform.scaleX": -1 });
		const mirrored = negatedPatch(growing(), "transform.scaleX");
		const next = clip(mirrored.params as never, mirrored.animations);
		expect(numberAt(next, "transform.scaleX", 0)).toBe(-1);
		expect(numberAt(next, "transform.scaleX", 500)).toBeCloseTo(-1.5);
		expect(numberAt(next, "transform.scaleY", 500)).toBeCloseTo(1.5);
		const back = negatedPatch(next, "transform.scaleX");
		expect(numberAt(clip(back.params as never, back.animations), "transform.scaleX", 1000)).toBe(2);
	});
});

describe("the size of a text over time", () => {
	test("its keyframes are found", () => {
		const animations = {
			fontSize: { keys: [{ id: "a", time: at(0), value: 10, segmentToNext: "linear", tangentMode: "auto" }, { id: "b", time: at(1000), value: 30, segmentToNext: "linear", tangentMode: "auto" }] },
		} as never;
		expect(hasKeyframesForPath({ animations, propertyPath: "fontSize" })).toBe(true);
		expect(resolveAnimationPathValueAtTime({ animations, propertyPath: "fontSize", localTime: 500, fallbackValue: 15 })).toBeCloseTo(20);
	});
});
