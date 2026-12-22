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
	const shapes = [{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, { width: 1080, height: 1080 }];
	for (const template of PROJECT_TEMPLATES) {
		for (const [i, count] of [template.min, template.max, template.max + 5].entries()) {
			const canvas = shapes[i];
			const plan = template.build(count, { canvas, arabic: i % 2 === 1 });
			expect(plan.canvas).toEqual(canvas);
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

test("one template per idea, each in both languages", () => {
	const options = { canvas: { width: 1080, height: 1920 } };
	const names = PROJECT_TEMPLATES.map((template) => template.name);
	expect(new Set(names).size).toBe(names.length);
	expect(new Set(PROJECT_TEMPLATES.map((template) => template.id)).size).toBe(names.length);
	const titles: string[] = [];
	for (const template of PROJECT_TEMPLATES) {
		expect(template.scenes.length).toBeGreaterThan(0);
		const words = (arabic: boolean) => {
			const plan = template.build(4, { ...options, arabic });
			return [...plan.texts.map((text) => text.content), ...plan.clips.flatMap((clip) => clip.textMask?.content ?? [])].join(" ");
		};
		expect([template.id, /[\u0600-\u06ff]/.test(words(true))]).toEqual([template.id, true]);
		expect([template.id, /[\u0600-\u06ff]/.test(words(false))]).toEqual([template.id, false]);
		titles.push(words(true));
	}
	// No two templates say the same thing.
	expect(titles.filter((title, i) => titles.indexOf(title) !== i)).toEqual([]);
});
