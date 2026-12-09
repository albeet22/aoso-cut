import { describe, expect, test } from "bun:test";
import { planSlideshow, poseTransform, slideSeconds } from "../plan";

describe("slideshow plan", () => {
	test("photo length snaps to half bars of the music", () => {
		// 120 bpm: a bar is 2s, half a bar 1s.
		expect(slideSeconds({ seconds: 3.2, bpm: 120 })).toBe(3);
		// 70 bpm: half a bar ≈ 1.714s, so 3s → 2 half bars.
		expect(slideSeconds({ seconds: 3, bpm: 70 })).toBeCloseTo((60 / 70) * 4, 6);
		expect(slideSeconds({ seconds: 2.5, bpm: null })).toBe(2.5);
	});

	test("slides follow each other, transitions from the second on", () => {
		const plan = planSlideshow({ count: 3, seconds: 2, motion: "kenburns", transition: "mixed", transitionSeconds: 0.6 });
		expect(plan.map((s) => s.start)).toEqual([0, 2, 4]);
		expect(plan[0].transition).toBeUndefined();
		expect(plan[1].transition?.type).toBe("dissolve");
		expect(plan[2].transition?.type).toBe("zoom-in");
		// Neighbours move differently.
		expect(plan[0].to).not.toEqual(plan[1].to);
		const none = planSlideshow({ count: 2, seconds: 2, motion: "none", transition: "none", transitionSeconds: 0.6 });
		expect(none[1].transition).toBeUndefined();
		expect(none[0].from).toEqual(none[0].to);
	});

	test("camera never shows the picture's edge", () => {
		const canvas = { width: 1920, height: 1080 };
		const square = { width: 1000, height: 1000 };
		const pose = poseTransform({ zoom: 1.15, x: 1, y: -1 }, canvas, square);
		// Cover for a square in 16:9 is 1920/1080 of contain.
		expect(pose.scale).toBeCloseTo((1920 / 1080) * 1.15, 6);
		const shown = 1080 * pose.scale; // contained square is 1080 tall
		expect(pose.x).toBe(Math.round((shown - 1920) / 2));
		expect(pose.y).toBe(-Math.round((shown - 1080) / 2));
		const still = poseTransform({ zoom: 1, x: 0, y: 0 }, canvas, { width: 1920, height: 1080 });
		expect(still).toEqual({ scale: 1, x: 0, y: 0 });
	});
});
