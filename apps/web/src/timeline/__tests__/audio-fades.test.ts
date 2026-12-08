// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, mock, test } from "bun:test";

const T = 120000;
mock.module("@/wasm", () => ({ TICKS_PER_SECOND: T }));
mock.module("@/animation/keyframe-query", () => ({ hasKeyframesForPath: () => false }));
mock.module("@/animation/values", () => ({ resolveNumberAtTime: ({ baseValue }: { baseValue: number }) => baseValue }));
const { resolveFadeMultiplier, hasAnimatedVolume, resolveEffectiveAudioGain } = await import("@/timeline/audio-state");

const clip = (params: Record<string, unknown>, seconds = 10) =>
	({ type: "audio", duration: seconds * T, params: { volume: 0, ...params } }) as never;

test("no fades: unity gain and no automation", () => {
	const c = clip({});
	expect(resolveFadeMultiplier({ element: c, localTime: 0 })).toBe(1);
	expect(hasAnimatedVolume({ element: c })).toBe(false);
});

test("fade in rises from silence, fade out ends silent", () => {
	const c = clip({ "audio.fadeIn": 2, "audio.fadeOut": 3 });
	expect(hasAnimatedVolume({ element: c })).toBe(true);
	expect(resolveFadeMultiplier({ element: c, localTime: 0 })).toBeCloseTo(0, 5);
	expect(resolveFadeMultiplier({ element: c, localTime: 1 })).toBeGreaterThan(0.5);
	expect(resolveFadeMultiplier({ element: c, localTime: 5 })).toBe(1);
	expect(resolveFadeMultiplier({ element: c, localTime: 10 })).toBeCloseTo(0, 5);
	expect(resolveEffectiveAudioGain({ element: c, localTime: 5 })).toBeCloseTo(1, 5);
});

test("fades longer than the clip are shared out", () => {
	const c = clip({ "audio.fadeIn": 4, "audio.fadeOut": 4 }, 2);
	const mid = resolveFadeMultiplier({ element: c, localTime: 1 });
	expect(mid).toBeGreaterThan(0.9);
});
