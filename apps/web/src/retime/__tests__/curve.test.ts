// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import {
	SPEED_CURVE_PRESETS,
	clipAtSource,
	curveDurationFactor,
	mirrorCurvePoints,
	sourceAtClip,
	speedAt,
} from "@/retime/curve";
import {
	getClipTimeAtSourceTime,
	getSourceTimeAtClipTime,
	getTimelineDurationForSourceSpan,
	splitRetimeAtClipTime,
} from "@/retime";
import type { RetimeConfig } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";

const flat2x = [{ x: 0, y: 2 }, { x: 1, y: 2 }];

describe("speed curves", () => {
	test("a flat curve behaves like constant speed", () => {
		expect(curveDurationFactor(flat2x)).toBeCloseTo(0.5, 6);
		expect(sourceAtClip(flat2x, 0.25)).toBeCloseTo(0.5, 6);
	});

	test("clip time and source time are inverses for every preset", () => {
		for (const preset of SPEED_CURVE_PRESETS) {
			for (const u of [0, 0.1, 0.33, 0.5, 0.77, 0.99, 1]) {
				expect(sourceAtClip(preset.points, clipAtSource(preset.points, u))).toBeCloseTo(u, 4);
			}
		}
	});

	test("slow parts take longer than fast parts", () => {
		const hero = SPEED_CURVE_PRESETS.find((p) => p.id === "hero")!.points;
		const slow = clipAtSource(hero, 0.6) - clipAtSource(hero, 0.45);
		const fast = clipAtSource(hero, 0.3) - clipAtSource(hero, 0.15);
		expect(slow).toBeGreaterThan(fast * 3);
	});

	test("ticks and seconds give the same answer", () => {
		const spanTicks = 6 * TICKS_PER_SECOND;
		const retime: RetimeConfig = {
			rate: 1,
			curve: { points: SPEED_CURVE_PRESETS[0].points, spanTicks },
		};
		const ticks = getSourceTimeAtClipTime({ clipTime: 2 * TICKS_PER_SECOND, retime });
		const seconds = getSourceTimeAtClipTime({ clipTime: 2, retime, unit: "seconds" });
		expect(ticks / TICKS_PER_SECOND).toBeCloseTo(seconds, 6);
		expect(
			getClipTimeAtSourceTime({ sourceTime: seconds, retime, unit: "seconds" }),
		).toBeCloseTo(2, 5);
		const duration = getTimelineDurationForSourceSpan({ sourceSpan: spanTicks, retime });
		expect(getSourceTimeAtClipTime({ clipTime: duration, retime })).toBeCloseTo(spanTicks, -1);
	});

	test("splitting keeps both halves playing exactly as before", () => {
		const total = 8 * TICKS_PER_SECOND;
		const retime: RetimeConfig = {
			rate: 1,
			curve: { points: SPEED_CURVE_PRESETS[0].points, spanTicks: total },
		};
		const splitClip = getTimelineDurationForSourceSpan({ sourceSpan: total, retime }) * 0.4;
		const leftSpan = getSourceTimeAtClipTime({ clipTime: splitClip, retime });
		const { left, right } = splitRetimeAtClipTime({
			retime,
			leftSourceSpan: leftSpan,
			totalSourceSpan: total,
		});
		for (const f of [0.2, 0.5, 0.9]) {
			const t = splitClip * f;
			expect(getSourceTimeAtClipTime({ clipTime: t, retime: left })).toBeCloseTo(
				getSourceTimeAtClipTime({ clipTime: t, retime }),
				-2,
			);
		}
		const later = splitClip * 1.5;
		expect(leftSpan + getSourceTimeAtClipTime({ clipTime: later - splitClip, retime: right })).toBeCloseTo(
			getSourceTimeAtClipTime({ clipTime: later, retime }),
			-3,
		);
	});

	test("mirroring keeps the length and flips the shape", () => {
		const ramp = SPEED_CURVE_PRESETS.find((p) => p.id === "ramp-up")!.points;
		const mirrored = mirrorCurvePoints(ramp);
		expect(curveDurationFactor(mirrored)).toBeCloseTo(curveDurationFactor(ramp), 6);
		expect(speedAt(mirrored, 0)).toBeCloseTo(speedAt(ramp, 1), 6);
	});
});
