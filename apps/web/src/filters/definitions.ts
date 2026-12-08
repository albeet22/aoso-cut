// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Colour filters and adjustments for video and image clips.
 *
 * Everything is expressed as a CSS filter string, which the renderer applies
 * while drawing each frame, so preview and export always match.
 */

export interface ColorAdjust {
	/** All in -100..100 except hue (-180..180 degrees). */
	brightness: number;
	contrast: number;
	saturation: number;
	warmth: number;
	hue: number;
	fade: number;
}

export interface ClipColorFilter {
	preset: string | null;
	/** Preset strength, 0..100. */
	intensity: number;
	adjust: ColorAdjust;
}

export const DEFAULT_ADJUST: ColorAdjust = {
	brightness: 0,
	contrast: 0,
	saturation: 0,
	warmth: 0,
	hue: 0,
	fade: 0,
};

export const DEFAULT_COLOR_FILTER: ClipColorFilter = {
	preset: null,
	intensity: 100,
	adjust: DEFAULT_ADJUST,
};

interface FilterParts {
	brightness?: number; // multiplier offset, e.g. 0.1 = +10%
	contrast?: number;
	saturate?: number;
	sepia?: number; // 0..1
	grayscale?: number; // 0..1
	hue?: number; // degrees
}

export interface FilterPreset {
	id: string;
	name: string;
	parts: FilterParts;
}

export const FILTER_PRESETS: FilterPreset[] = [
	{ id: "vivid", name: "Vivid", parts: { saturate: 0.55, contrast: 0.12 } },
	{ id: "pop", name: "Pop", parts: { saturate: 0.8, contrast: 0.2, brightness: 0.04 } },
	{ id: "bright", name: "Bright", parts: { brightness: 0.18, contrast: -0.05 } },
	{ id: "warm", name: "Warm", parts: { sepia: 0.28, saturate: 0.2, hue: -8 } },
	{ id: "sunset", name: "Sunset", parts: { sepia: 0.4, saturate: 0.5, hue: -18, contrast: 0.08 } },
	{ id: "cool", name: "Cool", parts: { saturate: 0.1, hue: 14, brightness: 0.03 } },
	{ id: "teal", name: "Teal & orange", parts: { sepia: 0.2, saturate: 0.45, hue: -12, contrast: 0.15 } },
	{ id: "vintage", name: "Vintage", parts: { sepia: 0.45, contrast: -0.12, brightness: 0.06, saturate: -0.15 } },
	{ id: "fade", name: "Faded", parts: { contrast: -0.28, brightness: 0.08, saturate: -0.25 } },
	{ id: "matte", name: "Matte", parts: { contrast: -0.18, saturate: -0.1, brightness: 0.02 } },
	{ id: "dramatic", name: "Dramatic", parts: { contrast: 0.45, saturate: -0.2, brightness: -0.06 } },
	{ id: "moody", name: "Moody", parts: { contrast: 0.25, saturate: -0.35, brightness: -0.1, hue: 8 } },
	{ id: "bw", name: "B&W", parts: { grayscale: 1, contrast: 0.1 } },
	{ id: "noir", name: "Noir", parts: { grayscale: 1, contrast: 0.55, brightness: -0.08 } },
	{ id: "sepia", name: "Sepia", parts: { sepia: 0.9, contrast: 0.05 } },
	{ id: "dreamy", name: "Dreamy", parts: { brightness: 0.12, contrast: -0.2, saturate: 0.2, hue: -6 } },
	{ id: "cyber", name: "Cyber", parts: { hue: 40, saturate: 0.6, contrast: 0.15 } },
	{ id: "invert-hue", name: "Psychedelic", parts: { hue: 150, saturate: 0.4 } },
	{ id: "cinematic", name: "Cinematic", parts: { contrast: 0.22, saturate: -0.12, sepia: 0.14, hue: -6, brightness: -0.03 } },
	{ id: "golden", name: "Golden hour", parts: { sepia: 0.35, saturate: 0.35, brightness: 0.06, hue: -10 } },
	{ id: "warm-film", name: "Warm film", parts: { contrast: -0.08, sepia: 0.22, saturate: -0.08, brightness: 0.04 } },
	{ id: "desert", name: "Desert", parts: { sepia: 0.5, saturate: 0.2, contrast: 0.1, brightness: 0.05 } },
	{ id: "lush", name: "Lush", parts: { saturate: 0.45, hue: -4, contrast: 0.08 } },
	{ id: "rose", name: "Rose", parts: { hue: -22, saturate: 0.25, brightness: 0.05, sepia: 0.1 } },
	{ id: "pastel", name: "Pastel", parts: { contrast: -0.25, brightness: 0.12, saturate: -0.05 } },
	{ id: "arctic", name: "Arctic", parts: { hue: 20, saturate: -0.2, brightness: 0.08, contrast: 0.05 } },
	{ id: "night", name: "Night", parts: { brightness: -0.18, hue: 18, saturate: -0.2, contrast: 0.15 } },
	{ id: "steel", name: "Cold steel", parts: { sepia: 0.6, saturate: -0.3, hue: 180, contrast: 0.12 } },
	{ id: "punch", name: "Punch", parts: { contrast: 0.35, saturate: 0.35, brightness: -0.02 } },
	{ id: "soft-glow", name: "Soft glow", parts: { brightness: 0.15, contrast: -0.12, saturate: 0.1 } },
];

const presetById = new Map(FILTER_PRESETS.map((preset) => [preset.id, preset]));

export function getFilterPreset(id: string | null | undefined): FilterPreset | null {
	return id ? (presetById.get(id) ?? null) : null;
}

function round(value: number): string {
	return (Math.round(value * 1000) / 1000).toString();
}

/** Build the CSS filter string, or "" when nothing changes the image. */
export function buildCssFilter(filter: ClipColorFilter | undefined | null): string {
	if (!filter) return "";
	const preset = getFilterPreset(filter.preset);
	const k = preset ? Math.min(1, Math.max(0, filter.intensity / 100)) : 0;
	const p = preset?.parts ?? {};
	const a = filter.adjust ?? DEFAULT_ADJUST;

	const warm = a.warmth / 100;
	const brightness = 1 + (p.brightness ?? 0) * k + a.brightness / 200;
	const contrast = 1 + (p.contrast ?? 0) * k + a.contrast / 100;
	const saturate =
		1 + (p.saturate ?? 0) * k + a.saturation / 100 + Math.abs(warm) * 0.15;
	const sepia = (p.sepia ?? 0) * k + Math.max(0, warm) * 0.3;
	const grayscale = (p.grayscale ?? 0) * k;
	const hue = (p.hue ?? 0) * k + a.hue + (warm < 0 ? -warm * 14 : -warm * 6);
	const fade = Math.max(0, a.fade) / 100;

	const parts: string[] = [];
	if (Math.abs(brightness - 1) > 0.001) parts.push(`brightness(${round(brightness)})`);
	if (Math.abs(contrast - 1) > 0.001) parts.push(`contrast(${round(Math.max(0, contrast))})`);
	if (Math.abs(saturate - 1) > 0.001) parts.push(`saturate(${round(Math.max(0, saturate))})`);
	if (sepia > 0.001) parts.push(`sepia(${round(Math.min(1, sepia))})`);
	if (grayscale > 0.001) parts.push(`grayscale(${round(Math.min(1, grayscale))})`);
	if (Math.abs(hue) > 0.05) parts.push(`hue-rotate(${round(hue)}deg)`);
	if (fade > 0.001) {
		// Lift blacks and flatten: lower contrast and raise brightness together.
		parts.push(`contrast(${round(1 - fade * 0.45)})`, `brightness(${round(1 + fade * 0.25)})`);
	}
	return parts.join(" ");
}

export function isFilterActive(filter: ClipColorFilter | undefined | null): boolean {
	return buildCssFilter(filter) !== "";
}
