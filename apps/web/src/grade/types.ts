// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Colour grading for video and image clips: colour wheels, curves, per-colour
 * HSL and imported .cube LUTs. Everything is baked into one 3D lookup table
 * (see ./lut.ts) that the renderer applies in a single GPU pass, so preview
 * and export always match.
 */

/** A curve point; both axes 0..1. */
export interface CurvePoint {
	x: number;
	y: number;
}

export type CurveChannel = "master" | "red" | "green" | "blue";

export type GradeCurves = Partial<Record<CurveChannel, CurvePoint[]>>;

/** A colour wheel: x/y inside the unit disc pick the tint, luma is -1..1. */
export interface WheelValue {
	x: number;
	y: number;
	luma: number;
}

export type WheelRange = "shadows" | "midtones" | "highlights";

export type GradeWheels = Partial<Record<WheelRange, WheelValue>>;

export type HslBandId = "red" | "orange" | "yellow" | "green" | "aqua" | "blue" | "purple" | "magenta";

/** Per-colour changes, each -100..100. */
export interface HslBand {
	hue: number;
	saturation: number;
	lightness: number;
}

export type GradeHsl = Partial<Record<HslBandId, HslBand>>;

/** An imported 3D LUT, resampled to LUT_SIZE and stored as base64 uint16 RGB. */
export interface GradeLut {
	name: string;
	size: number;
	data: string;
}

export interface ClipGrade {
	wheels?: GradeWheels;
	curves?: GradeCurves;
	hsl?: GradeHsl;
	lut?: GradeLut;
	/** How much of the LUT to mix in, 0..1 (default 1). */
	lutAmount?: number;
}

/** Hue centres in degrees. */
export const HSL_BANDS: Array<{ id: HslBandId; label: string; hue: number; swatch: string }> = [
	{ id: "red", label: "Red", hue: 0, swatch: "#ef4444" },
	{ id: "orange", label: "Orange", hue: 30, swatch: "#f97316" },
	{ id: "yellow", label: "Yellow", hue: 60, swatch: "#eab308" },
	{ id: "green", label: "Green", hue: 120, swatch: "#22c55e" },
	{ id: "aqua", label: "Aqua", hue: 180, swatch: "#06b6d4" },
	{ id: "blue", label: "Blue", hue: 240, swatch: "#3b82f6" },
	{ id: "purple", label: "Purple", hue: 270, swatch: "#a855f7" },
	{ id: "magenta", label: "Magenta", hue: 300, swatch: "#ec4899" },
];

export const WHEEL_RANGES: Array<{ id: WheelRange; label: string }> = [
	{ id: "shadows", label: "Shadows" },
	{ id: "midtones", label: "Midtones" },
	{ id: "highlights", label: "Highlights" },
];

export const NEUTRAL_WHEEL: WheelValue = { x: 0, y: 0, luma: 0 };
export const NEUTRAL_BAND: HslBand = { hue: 0, saturation: 0, lightness: 0 };
export const IDENTITY_CURVE: CurvePoint[] = [
	{ x: 0, y: 0 },
	{ x: 1, y: 1 },
];

/** Size of the baked lookup table (33 is the usual grading size). */
export const LUT_SIZE = 33;

function isIdentityCurve(points: CurvePoint[] | undefined): boolean {
	if (!points || points.length === 0) return true;
	return points.every((p) => Math.abs(p.x - p.y) < 1e-4);
}

/** True when the grade changes the picture at all. */
export function isGradeActive(grade: ClipGrade | undefined): boolean {
	if (!grade) return false;
	if (grade.lut && (grade.lutAmount ?? 1) > 0.001) return true;
	for (const wheel of Object.values(grade.wheels ?? {})) {
		if (wheel && (Math.abs(wheel.x) > 1e-3 || Math.abs(wheel.y) > 1e-3 || Math.abs(wheel.luma) > 1e-3)) {
			return true;
		}
	}
	for (const points of Object.values(grade.curves ?? {})) {
		if (!isIdentityCurve(points)) return true;
	}
	for (const band of Object.values(grade.hsl ?? {})) {
		if (band && (band.hue !== 0 || band.saturation !== 0 || band.lightness !== 0)) return true;
	}
	return false;
}
