// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, mock, test } from "bun:test";

const T = 120000;
mock.module("@/wasm", () => ({ TICKS_PER_SECOND: T }));
mock.module("@/transitions/runtime", () => ({
	mergeFrames: (a: Record<string, number>, b: Record<string, number>) => ({
		...a,
		...b,
		opacity: (a.opacity ?? 1) * (b.opacity ?? 1),
		scale: (a.scale ?? 1) * (b.scale ?? 1),
	}),
}));
const { resolveMotionFrame, setMotionPreviewPaused } = await import("@/motion/runtime");
const { MOTION_PRESETS } = await import("@/motion/definitions");

test("every preset yields finite numbers", () => {
	for (const p of MOTION_PRESETS) {
		for (const x of [0, 0.25, 0.5, 0.75, 1]) {
			const f = p.frame(x, x * 3, 1);
			for (const k of ["dx","dy","scale","scaleX","scaleY","rotate","opacity","blurX","blurY"] as const) {
				const v = f[k];
				if (v !== undefined) expect(Number.isFinite(v)).toBe(true);
			}
		}
	}
	expect(MOTION_PRESETS.length).toBeGreaterThan(40);
});

test("in starts hidden/small and settles; out ends gone", () => {
	const motion = { in: { type: "in-fade", duration: 1 }, out: { type: "out-fade", duration: 1 } };
	const d = 5 * T;
	expect(resolveMotionFrame({ motion, clipTime: 0, duration: d })?.opacity).toBeCloseTo(0, 3);
	expect(resolveMotionFrame({ motion, clipTime: 2 * T, duration: d })).toBeNull();
	const end = resolveMotionFrame({ motion, clipTime: d - 1, duration: d })!;
	expect(end.opacity!).toBeLessThan(0.02);
	const pop = resolveMotionFrame({ motion: { in: { type: "in-pop", duration: 0.5 } }, clipTime: 0, duration: d })!;
	expect(pop.scale!).toBeLessThan(0.05);
});

test("in+out shrink to fit a short clip", () => {
	const motion = { in: { type: "in-fade", duration: 2 }, out: { type: "out-fade", duration: 2 } };
	const f = resolveMotionFrame({ motion, clipTime: 0.5 * T, duration: 1 * T })!;
	expect(f.opacity!).toBeGreaterThan(0);
});

test("slide out keeps travelling the same way as slide in", () => {
	const inF = resolveMotionFrame({ motion: { in: { type: "in-slide-left", duration: 1 } }, clipTime: 0, duration: 4 * T })!;
	const outF = resolveMotionFrame({ motion: { out: { type: "out-slide-left", duration: 1 } }, clipTime: 4 * T - 1, duration: 4 * T })!;
	expect(inF.dx!).toBeGreaterThan(0);  // arrives from the right
	expect(outF.dx!).toBeLessThan(0);    // leaves to the left
});

describe("preview start hold", () => {
	const motion = { in: { type: "in-pop", duration: 0.5 } };
	const duration = 3 * T;

	test("export keeps the entrance at its first frame", () => {
		setMotionPreviewPaused(true);
		const frame = resolveMotionFrame({ motion, clipTime: 0, duration });
		expect(frame).not.toBeNull();
	});

	test("paused preview shows the clip whole on its first frame", () => {
		setMotionPreviewPaused(true);
		const frame = resolveMotionFrame({
			motion: { ...motion, previewHoldStart: true },
			clipTime: 0,
			duration,
		});
		expect(frame).toBeNull();
	});

	test("playing preview still animates from the first frame", () => {
		setMotionPreviewPaused(false);
		const frame = resolveMotionFrame({
			motion: { ...motion, previewHoldStart: true },
			clipTime: 0,
			duration,
		});
		expect(frame).not.toBeNull();
		setMotionPreviewPaused(true);
	});
});
