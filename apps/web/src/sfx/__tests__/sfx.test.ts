// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { renderSfx, SFX_CATEGORIES, SFX_LIBRARY } from "@/sfx/library";
import { SFX_RATE } from "@/sfx/synth";

test("every sound renders clean, audible stereo", () => {
	const ids = new Set<string>();
	for (const def of SFX_LIBRARY) {
		expect(ids.has(def.id)).toBe(false);
		ids.add(def.id);
		expect(SFX_CATEGORIES.some((c) => c.key === def.category)).toBe(true);
		const channels = renderSfx(def.id);
		expect(channels?.length).toBe(2);
		const [l, r] = channels!;
		expect(l.length).toBe(r.length);
		const seconds = l.length / SFX_RATE;
		expect(seconds).toBeGreaterThan(0.04);
		// Beats loop for a bar or two; everything else is short.
		expect(seconds).toBeLessThan(8);
		let peak = 0;
		let nonFinite = 0;
		for (const data of channels!) {
			for (const v of data) {
				if (!Number.isFinite(v)) nonFinite++;
				peak = Math.max(peak, Math.abs(v));
			}
		}
		expect(nonFinite).toBe(0);
		// Normalised to -1 dBFS, never clipping.
		expect(peak).toBeGreaterThan(0.85);
		expect(peak).toBeLessThanOrEqual(0.9);
		// Starts and ends silent (no clicks).
		expect(Math.abs(l[0])).toBeLessThan(1e-6);
		expect(Math.abs(l[l.length - 1])).toBeLessThan(1e-6);
	}
	expect(SFX_LIBRARY.length).toBeGreaterThanOrEqual(30);
}, 120_000);

test("rendering is deterministic", () => {
	const a = SFX_LIBRARY.find((s) => s.id === "applause")!.render();
	const b = SFX_LIBRARY.find((s) => s.id === "applause")!.render();
	expect(a[0].slice(0, 2000)).toEqual(b[0].slice(0, 2000));
});
