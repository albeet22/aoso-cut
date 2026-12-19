// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { planDuration, PROJECT_TEMPLATES } from "@/templates/definitions";
import { getTransitionDefinition } from "@/transitions/definitions";
import { getFxDefinition } from "@/fx/definitions";
import { TEXT_PRESETS } from "@/text/presets";
import { getSfx } from "@/sfx/library";
import { getMotionPreset } from "@/motion/definitions";

test("every template refers only to things that exist", () => {
	for (const template of PROJECT_TEMPLATES) {
		for (const count of [template.min, template.max, template.max + 5]) {
			const plan = template.build(count);
			const total = planDuration(plan);
			// A clip can use the same video twice (the letters intro), so count videos.
			const media = new Set(plan.clips.map((c) => c.media));
			expect(media.size).toBeGreaterThanOrEqual(template.min);
			expect(media.size).toBeLessThanOrEqual(template.max);
			expect(Math.max(...media)).toBeLessThan(Math.max(count, template.min));
			for (const clip of plan.clips) {
				expect(clip.seconds).toBeGreaterThan(0);
				if (clip.transition) expect(getTransitionDefinition(clip.transition.type)).not.toBeNull();
				for (const f of clip.fx ?? []) expect(getFxDefinition(f.type)).not.toBeNull();
				for (const slot of [clip.motion?.in, clip.motion?.out, clip.motion?.loop]) {
					if (slot) expect(getMotionPreset(slot.type)).not.toBeNull();
				}
			}
			for (const text of plan.texts) {
				expect(TEXT_PRESETS.some((p) => p.id === text.preset)).toBe(true);
				expect(text.start).toBeGreaterThanOrEqual(0);
				expect(text.start + text.seconds).toBeLessThanOrEqual(total + 1e-6);
				for (const slot of [text.motion?.in, text.motion?.out, text.motion?.loop]) {
					if (slot) expect(getMotionPreset(slot.type)).not.toBeNull();
				}
			}
			for (const sound of plan.sounds) {
				expect(getSfx(sound.id)).not.toBeNull();
				expect(sound.start).toBeLessThan(total);
			}
		}
	}
});
