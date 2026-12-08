// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { canvasForPreset, matchesAspect, PLATFORM_PRESETS } from "@/export/platform-presets";

const get = (id: string) => PLATFORM_PRESETS.find((p) => p.id === id)!;

test("canvas sizes for each shape", () => {
	expect(canvasForPreset(get("youtube"))).toEqual({ width: 1920, height: 1080 });
	expect(canvasForPreset(get("vertical"))).toEqual({ width: 1080, height: 1920 });
	expect(canvasForPreset(get("instagram-post"))).toEqual({ width: 1080, height: 1350 });
	expect(canvasForPreset(get("square"))).toEqual({ width: 1080, height: 1080 });
});

test("aspect matching", () => {
	expect(matchesAspect({ width: 1920, height: 1080 }, get("youtube"))).toBe(true);
	expect(matchesAspect({ width: 1920, height: 1080 }, get("vertical"))).toBe(false);
	expect(matchesAspect({ width: 720, height: 1280 }, get("vertical"))).toBe(true);
});
