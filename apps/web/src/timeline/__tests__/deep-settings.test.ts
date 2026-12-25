import { describe, expect, test } from "bun:test";
import { registerDefaultMasks } from "@/masks";
import { getElementKeyframes, upsertPathKeyframe } from "@/animation";
import type { TimelineElement } from "@/timeline";
import { resolveAnimationTarget } from "@/timeline/animation-targets";
import { deepSetting, filterAt, filterPath, fxAt, fxPath, maskPatch, maskPath, masksAt, styleAt, stylePath, withoutMovesOf } from "@/timeline/deep-settings";
import type { MediaTime } from "@/wasm";

registerDefaultMasks();
const T = 120000;
const mask = { id: "m-1", type: "ellipse", params: { feather: 0, inverted: false, strokeColor: "#fff", strokeWidth: 0, strokeAlign: "center", centerX: 0, centerY: 0, width: 0.5, height: 0.5, rotation: 0, scale: 1 } };
const clip = (more: object = {}) =>
	({
		id: "c", type: "video", name: "", mediaId: "m", startTime: 0, duration: 4 * T, trimStart: 0, trimEnd: 0, params: {},
		masks: [mask], videoFx: [{ id: "f", type: "glitch", amount: 0.2, enabled: true }], ...more,
	}) as unknown as Extract<TimelineElement, { type: "video" }>;

/** Keyframes the way the app makes them. */
const moved = (path: string, from: number, to: number, element: TimelineElement = clip()) => {
	const target = resolveAnimationTarget({ element, path });
	if (!target) throw new Error(`nothing at ${path}`);
	const at = (time: number, value: number, animations: TimelineElement["animations"]) =>
		upsertPathKeyframe({ animations, propertyPath: path, time: time as MediaTime, value, interpolation: "linear", channelLayout: target.channelLayout, coerceValue: target.coerceValue });
	return at(2 * T, to, at(0, from, element.animations));
};

describe("keyframes for what is not in a clip's params", () => {
	test("a mask, an effect, a colour and a corner all move", () => {
		const params = masksAt(clip().masks, moved(maskPath("m-1", "width"), 0.2, 1), T)?.[0].params as unknown as Record<string, number>;
		expect(params.width).toBeCloseTo(0.6);
		expect(params.height).toBe(0.5);
		expect(fxAt(clip().videoFx, moved(fxPath("f"), 0, 1), T)?.[0].amount).toBeCloseTo(0.5);
		expect(filterAt(undefined, moved(filterPath("brightness"), 0, 50), T)?.adjust).toMatchObject({ brightness: 25, contrast: 0 });
		expect(filterAt(undefined, moved(filterPath("intensity"), 100, 0), T)?.intensity).toBe(50);
		expect(styleAt(undefined, moved(stylePath("radius"), 0, 40), T)?.radius).toBe(20);
	});

	test("without keyframes nothing is copied", () => {
		const element = clip();
		expect(masksAt(element.masks, undefined, 0)).toBe(element.masks);
		expect(fxAt(element.videoFx, undefined, 0)).toBe(element.videoFx);
	});

	test("they show up as keyframes of the clip, and keep to their range", () => {
		const path = fxPath("f");
		expect(getElementKeyframes({ animations: moved(path, 0, 7) }).map((key) => [key.propertyPath, key.value])).toEqual([[path, 0], [path, 1]]);
	});

	test("a path to something that is gone leads nowhere", () => {
		expect(deepSetting(clip(), maskPath("other", "width"))).toBeNull();
		expect(deepSetting(clip(), fxPath("other"))).toBeNull();
		expect(resolveAnimationTarget({ element: clip({ type: "text" }), path: filterPath("hue") })).toBeNull();
	});

	test("dragging a mask's handle makes a keyframe only for what moves", () => {
		const element = clip({ animations: moved(maskPath("m-1", "centerX"), 0, 0.4) });
		const now = masksAt(element.masks, element.animations, T)?.[0];
		const dragged = { ...now, params: { ...now?.params, centerX: 0.9, centerY: 0.3 } } as NonNullable<typeof now>;
		const patch = maskPatch({ clip: element, mask: dragged, localTime: T as MediaTime }) as ReturnType<typeof clip>;
		expect(patch.masks?.[0].params).toMatchObject({ centerX: 0, centerY: 0.3 });
		expect(masksAt(patch.masks, patch.animations, T)?.[0].params).toMatchObject({ centerX: 0.9, centerY: 0.3 });
		expect(getElementKeyframes({ animations: patch.animations })).toHaveLength(3);
	});

	test("taking the mask off takes its keyframes too", () => {
		const both = clip({ animations: moved(maskPath("m-1", "width"), 0, 1) });
		const animations = moved(fxPath("f"), 0, 1, both);
		expect(Object.keys(withoutMovesOf(animations, "mask", "m-1") ?? {})).toEqual([fxPath("f")]);
		expect(withoutMovesOf(moved(fxPath("f"), 0, 1), "fx", "f")).toBeUndefined();
	});
});
