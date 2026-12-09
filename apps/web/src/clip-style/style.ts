// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Clip styling for videos and pictures: rounded corners, a border and a
 * drop shadow (handy for picture-in-picture). Drawn into the clip's own
 * frame; the shadow needs room around it, so the frame grows by `pad` and
 * the renderer scales the clip so the picture keeps its size.
 */

export interface ClipStyle {
	/** Corner roundness, 0..100 (% of half the short side). */
	radius: number;
	/** Border width, 0..20 (% of the short side / 10). */
	border: number;
	borderColor: string;
	shadow: boolean;
	/** Shadow softness and distance, 0..100. */
	shadowBlur: number;
	shadowDistance: number;
	shadowColor: string;
}

export const DEFAULT_CLIP_STYLE: ClipStyle = {
	radius: 0,
	border: 0,
	borderColor: "#ffffff",
	shadow: false,
	shadowBlur: 40,
	shadowDistance: 20,
	shadowColor: "#000000",
};

export const CLIP_STYLE_PRESETS: Array<{ id: string; name: string; style: Partial<ClipStyle> }> = [
	{ id: "none", name: "None", style: {} },
	{ id: "rounded", name: "Rounded", style: { radius: 25 } },
	{ id: "card", name: "Card", style: { radius: 18, shadow: true } },
	{ id: "frame", name: "White frame", style: { radius: 6, border: 6, borderColor: "#ffffff", shadow: true } },
	{ id: "capsule", name: "Capsule", style: { radius: 100, border: 4, borderColor: "#ffffff" } },
	{ id: "polaroid", name: "Photo", style: { radius: 2, border: 12, borderColor: "#f8f5ef", shadow: true, shadowBlur: 30 } },
];

export function isStyled(style: ClipStyle | undefined): style is ClipStyle {
	return Boolean(style && (style.radius > 0.5 || style.border > 0.05 || style.shadow));
}

/** Sizes in px for a frame of width × height. */
export function styleMetrics(style: ClipStyle, width: number, height: number) {
	const short = Math.min(width, height);
	const radius = (Math.max(0, Math.min(100, style.radius)) / 100) * (short / 2);
	const border = (Math.max(0, Math.min(20, style.border)) / 1000) * short;
	const blur = style.shadow ? (Math.max(0, style.shadowBlur) / 1000) * short : 0;
	const distance = style.shadow ? (Math.max(0, style.shadowDistance) / 1000) * short : 0;
	const pad = style.shadow ? Math.ceil(blur * 2 + distance) : 0;
	return { radius, border, blur, distance, pad };
}

/**
 * Scale to apply to the clip's transform when its frame grows by `pad` on
 * every side, so the picture itself keeps the same size on the canvas.
 */
export function paddedScaleFix(
	canvas: { width: number; height: number },
	source: { width: number; height: number },
	pad: number,
): number {
	if (pad <= 0) return 1;
	const before = Math.min(canvas.width / source.width, canvas.height / source.height);
	const after = Math.min(canvas.width / (source.width + 2 * pad), canvas.height / (source.height + 2 * pad));
	return before / after;
}
