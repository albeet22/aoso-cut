import { describe, expect, test } from "bun:test";
import { TICKS_PER_SECOND as T } from "@/wasm";
import { planBeatFit } from "./index";

describe("planBeatFit", () => {
	test("photos change exactly on beats, skipping beats closer than 0.35 s", () => {
		const beats = [0, 0.2, 0.5, 1, 1.5, 2].map((s) => s * T);
		const plan = planBeatFit({ start: 0, beats, clips: [{ room: Infinity }, { room: Infinity }, { room: Infinity }] });
		expect(plan.map((p) => (p.start + p.length) / T)).toEqual([0.5, 1, 1.5]);
		expect(plan[1].start).toBe(plan[0].start + plan[0].length);
	});

	test("a short video ends on the last beat it can reach", () => {
		const beats = [0.5, 1, 1.5, 2].map((s) => s * T);
		const plan = planBeatFit({ start: 0, beats, clips: [{ room: 1.2 * T }] });
		expect(plan[0].length).toBe(1 * T);
	});

	test("past the last beat clips keep a sensible length", () => {
		const plan = planBeatFit({ start: 0, beats: [0.5 * T], clips: [{ room: Infinity }, { room: Infinity }] });
		expect(plan[1].length).toBe(1.2 * T);
	});
});
