import { describe, expect, test } from "bun:test";
import type { ClipFx } from "@/fx/definitions";
import { placeFollowingRegions, trackedPointAt } from "../privacy";

const tracking = { times: [1, 2, 3], x: [0.1, 0.3, 0.5], y: [0.5, 0.5, 0.9], box: 0.1 };

describe("privacy blur", () => {
	test("interpolates and holds the ends", () => {
		expect(trackedPointAt(tracking, 1.5)?.x).toBeCloseTo(0.2);
		expect(trackedPointAt(tracking, 0)).toEqual({ x: 0.1, y: 0.5 });
		expect(trackedPointAt(tracking, 9)).toEqual({ x: 0.5, y: 0.9 });
	});

	test("moves only following areas", () => {
		const fx: ClipFx[] = [
			{ id: "a", type: "privacy-blur", amount: 1, enabled: true, region: { x: 0, y: 0, w: 0.2, h: 0.2, follow: true } },
			{ id: "b", type: "privacy-blur", amount: 1, enabled: true, region: { x: 0.7, y: 0.7, w: 0.2, h: 0.2 } },
		];
		const placed = placeFollowingRegions(fx, tracking, 2.5) ?? [];
		expect(placed[0].region?.x).toBeCloseTo(0.4);
		expect(placed[0].region?.y).toBeCloseTo(0.7);
		expect(placed[1].region?.x).toBe(0.7);
	});
});
