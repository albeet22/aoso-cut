// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Bakes a clip's grade into one RGB lookup table. Order: colour wheels,
 * curves, per-colour HSL, then the imported LUT mixed in by lutAmount.
 */
import { buildCurve, clamp01 } from "./curves";
import { decodeLut, sampleCube } from "./cube";
import { type ClipGrade, HSL_BANDS, LUT_SIZE, type WheelValue } from "./types";

/** How far a full wheel push moves each range (0..1 of full scale). */
const WHEEL_STRENGTH = { shadows: 0.22, midtones: 0.18, highlights: 0.22 } as const;
const LUMA_STRENGTH = { shadows: 0.25, midtones: 0.2, highlights: 0.25 } as const;
/** Hue band reach in degrees on each side of its centre. */
const BAND_WIDTH = 45;

/** Tint direction for a wheel position; mean zero so it shifts colour, not brightness. */
export function wheelTint(wheel: WheelValue | undefined): [number, number, number] {
	if (!wheel) return [0, 0, 0];
	const r = Math.min(1, Math.hypot(wheel.x, wheel.y));
	if (r < 1e-6) return [0, 0, 0];
	// Red sits at the top of the wheel, like most grading apps.
	const angle = Math.atan2(wheel.x, wheel.y);
	return [
		Math.cos(angle) * r,
		Math.cos(angle - (2 * Math.PI) / 3) * r,
		Math.cos(angle + (2 * Math.PI) / 3) * r,
	];
}

export type GradeFn = (rgb: [number, number, number]) => [number, number, number];

/** The grade as a per-pixel function (used to bake the LUT, and by tests). */
export function buildGradeFn(grade: ClipGrade): GradeFn {
	const ranges = ["shadows", "midtones", "highlights"] as const;
	const tints = ranges.map((range) => wheelTint(grade.wheels?.[range]));
	const lumas = ranges.map((range) => grade.wheels?.[range]?.luma ?? 0);
	const master = buildCurve(grade.curves?.master);
	const red = buildCurve(grade.curves?.red);
	const green = buildCurve(grade.curves?.green);
	const blue = buildCurve(grade.curves?.blue);
	const hslBands = HSL_BANDS.map((band) => {
		const v = grade.hsl?.[band.id];
		return { center: band.hue, hue: v?.hue ?? 0, sat: v?.saturation ?? 0, light: v?.lightness ?? 0 };
	}).filter((b) => b.hue !== 0 || b.sat !== 0 || b.light !== 0);
	const external = grade.lut ? decodeLut(grade.lut) : null;
	const lutAmount = clamp01(grade.lutAmount ?? 1);
	const sample = [0, 0, 0];

	return ([r0, g0, b0]) => {
		let r = r0;
		let g = g0;
		let b = b0;

		// Colour wheels, weighted by the pixel's brightness.
		const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		const weights = [(1 - l) * (1 - l), 4 * l * (1 - l), l * l];
		for (let k = 0; k < 3; k++) {
			const w = weights[k];
			if (w === 0) continue;
			const range = ranges[k];
			const lift = lumas[k] * LUMA_STRENGTH[range];
			r += w * (tints[k][0] * WHEEL_STRENGTH[range] + lift);
			g += w * (tints[k][1] * WHEEL_STRENGTH[range] + lift);
			b += w * (tints[k][2] * WHEEL_STRENGTH[range] + lift);
		}
		r = clamp01(r);
		g = clamp01(g);
		b = clamp01(b);

		// Curves: master first, then each channel.
		r = red(master(r));
		g = green(master(g));
		b = blue(master(b));

		// Per-colour hue / saturation / lightness.
		if (hslBands.length > 0) {
			const [h, s, li] = rgbToHsl(r, g, b);
			if (s > 1e-4) {
				let dh = 0;
				let ds = 0;
				let dl = 0;
				for (const band of hslBands) {
					let d = Math.abs(h - band.center) % 360;
					if (d > 180) d = 360 - d;
					if (d >= BAND_WIDTH) continue;
					const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / BAND_WIDTH);
					dh += w * band.hue;
					ds += w * band.sat;
					dl += w * band.light;
				}
				if (dh !== 0 || ds !== 0 || dl !== 0) {
					const nh = (h + (dh / 100) * 30 + 360) % 360;
					const ns = clamp01(s * (1 + ds / 100));
					// Lightness follows saturation so greys stay put.
					const nl = clamp01(li + (dl / 100) * 0.35 * s);
					[r, g, b] = hslToRgb(nh, ns, nl);
				}
			}
		}

		// Imported LUT.
		if (external && lutAmount > 0) {
			sampleCube(external, r, g, b, sample);
			r += (sample[0] - r) * lutAmount;
			g += (sample[1] - g) * lutAmount;
			b += (sample[2] - b) * lutAmount;
		}
		return [clamp01(r), clamp01(g), clamp01(b)];
	};
}

/** RGBA8 3D texture data (red fastest), size³ × 4 bytes. */
export function bakeGradeLut(grade: ClipGrade, size = LUT_SIZE): Uint8Array {
	const fn = buildGradeFn(grade);
	const out = new Uint8Array(size * size * size * 4);
	let i = 0;
	const px: [number, number, number] = [0, 0, 0];
	for (let b = 0; b < size; b++) {
		for (let g = 0; g < size; g++) {
			for (let r = 0; r < size; r++) {
				px[0] = r / (size - 1);
				px[1] = g / (size - 1);
				px[2] = b / (size - 1);
				const [or, og, ob] = fn(px);
				out[i++] = Math.round(or * 255);
				out[i++] = Math.round(og * 255);
				out[i++] = Math.round(ob * 255);
				out[i++] = 255;
			}
		}
	}
	return out;
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	const d = max - min;
	if (d < 1e-9) return [0, 0, l];
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	let h: number;
	if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
	else if (max === g) h = ((b - r) / d + 2) * 60;
	else h = ((r - g) / d + 4) * 60;
	return [h, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
	if (s <= 0) return [l, l, l];
	const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	const p = 2 * l - q;
	const hk = h / 360;
	const channel = (t: number) => {
		let x = t;
		if (x < 0) x += 1;
		if (x > 1) x -= 1;
		if (x < 1 / 6) return p + (q - p) * 6 * x;
		if (x < 1 / 2) return q;
		if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
		return p;
	};
	return [channel(hk + 1 / 3), channel(hk), channel(hk - 1 / 3)];
}
