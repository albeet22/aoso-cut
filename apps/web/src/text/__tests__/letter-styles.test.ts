import { describe, expect, test } from "bun:test";
import { LETTER_STYLES, letterPose, letterTiming, letterUnits } from "@/text/letters";
import { MOTION_PRESETS } from "@/motion/definitions";

describe("letter and word animations", () => {
	test("every style gives finite poses over the whole clip, and settles", () => {
		for (const { id, loop } of LETTER_STYLES) {
			for (const by of ["letter", "word"] as const) {
				for (let t = 0; t <= 4; t += 0.05) {
					for (let i = 0; i < 5; i++) {
						const pose = letterPose({ anim: { style: id, speed: 1, by, out: true }, time: t, duration: 4 }, i, 5);
						for (const value of Object.values(pose)) expect(Number.isFinite(value)).toBe(true);
						expect(pose.alpha).toBeGreaterThanOrEqual(0);
					}
				}
				if (!loop) {
					const mid = letterPose({ anim: { style: id, speed: 1, by }, time: 3.5, duration: 4 }, 0, 5);
					expect(mid.alpha).toBe(1);
					expect(mid.blur ?? 0).toBe(0);
				}
			}
		}
	});

	test("words come in one after another, spread over the clip", () => {
		const { stagger } = letterTiming(4, 4, 1, true);
		expect(stagger).toBeGreaterThan(0.3);
		const at = (t: number, i: number) => letterPose({ anim: { style: "dream", speed: 1, by: "word" }, time: t, duration: 4 }, i, 4).alpha;
		expect(at(0.05, 0)).toBeGreaterThan(at(0.05, 3));
	});

	test("by word keeps Latin words whole", () => {
		expect(letterUnits("you rest", true).filter((u) => !u.space).map((u) => u.text)).toEqual(["you", "rest"]);
		expect(letterUnits("you", false).length).toBe(3);
	});

	test("every whole-clip animation gives finite frames", () => {
		for (const preset of MOTION_PRESETS) {
			for (const p of [0, 0.3, 0.7, 1]) {
				const frame = preset.frame(p, p * 3, 1);
				for (const [key, value] of Object.entries(frame)) if (key !== "mask") expect(Number.isFinite(value as number)).toBe(true);
			}
		}
	});
});
