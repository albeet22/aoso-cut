// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Cover images (thumbnails): a frame of the video, cropped to the target
 * size, made punchier, with a big headline on top. Original styles.
 */
export interface CoverSize {
	id: string;
	label: string;
	width: number;
	height: number;
}

export const COVER_SIZES: CoverSize[] = [
	{ id: "youtube", label: "YouTube", width: 1280, height: 720 },
	{ id: "vertical", label: "Shorts / TikTok", width: 1080, height: 1920 },
	{ id: "square", label: "Square", width: 1080, height: 1080 },
	{ id: "portrait", label: "Instagram", width: 1080, height: 1350 },
];

export type CoverTextStyle = "bold-yellow" | "white-box" | "red-box" | "neon" | "clean";
export type CoverPlace = "top" | "middle" | "bottom";

export const COVER_TEXT_STYLES: Array<{ id: CoverTextStyle; label: string }> = [
	{ id: "bold-yellow", label: "Bold yellow" },
	{ id: "white-box", label: "White box" },
	{ id: "red-box", label: "Red box" },
	{ id: "neon", label: "Neon" },
	{ id: "clean", label: "Clean" },
];

export interface CoverOptions {
	size: CoverSize;
	headline: string;
	subline: string;
	style: CoverTextStyle;
	place: CoverPlace;
	/** 0..1: more contrast and colour. */
	pop: number;
	/** 0..1: darker edges. */
	vignette: number;
	/** Focus of the crop, 0..1 across the frame. */
	focusX: number;
}

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const FONT = '"Anton", "Cairo", "Segoe UI", Impact, system-ui, sans-serif';
const SUB_FONT = '"Inter", "Cairo", "Segoe UI", system-ui, sans-serif';

/** Source rectangle that fills the target (cover), slid sideways to `focusX`. */
export function coverCrop(
	source: { width: number; height: number },
	target: { width: number; height: number },
	focusX = 0.5,
): { sx: number; sy: number; sw: number; sh: number } {
	const scale = Math.max(target.width / source.width, target.height / source.height);
	const sw = target.width / scale;
	const sh = target.height / scale;
	const sx = Math.max(0, Math.min(source.width - sw, focusX * source.width - sw / 2));
	const sy = (source.height - sh) / 2;
	return { sx, sy, sw, sh };
}

/** Splits a headline into at most `maxLines` lines that fit `width`. */
export function layoutHeadline(
	measure: (text: string, size: number) => number,
	text: string,
	width: number,
	maxSize: number,
	maxLines = 3,
): { lines: string[]; size: number } {
	const words = text.trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return { lines: [], size: maxSize };
	for (let size = maxSize; size >= 12; size = Math.floor(size * 0.92)) {
		const lines: string[] = [];
		let line = "";
		for (const word of words) {
			const next = line ? `${line} ${word}` : word;
			if (line && measure(next, size) > width) {
				lines.push(line);
				line = word;
			} else {
				line = next;
			}
		}
		lines.push(line);
		if (lines.length <= maxLines && lines.every((l) => measure(l, size) <= width)) return { lines, size };
	}
	return { lines: [words.join(" ")], size: 12 };
}

type Ctx = CanvasRenderingContext2D;

function drawLines(ctx: Ctx, lines: string[], size: number, x: number, y: number, style: CoverTextStyle) {
	const lineHeight = size * 1.08;
	lines.forEach((line, i) => {
		const ly = y + i * lineHeight;
		ctx.direction = ARABIC.test(line) ? "rtl" : "ltr";
		const w = ctx.measureText(line).width;
		if (style === "white-box" || style === "red-box") {
			const padX = size * 0.22;
			const padY = size * 0.1;
			ctx.save();
			ctx.fillStyle = style === "white-box" ? "#ffffff" : "#e11d2a";
			ctx.shadowColor = "rgba(0,0,0,0.35)";
			ctx.shadowBlur = size * 0.15;
			ctx.fillRect(x - w / 2 - padX, ly - size * 0.55 - padY, w + padX * 2, size * 1.05 + padY * 2);
			ctx.restore();
			ctx.fillStyle = style === "white-box" ? "#111111" : "#ffffff";
			ctx.fillText(line, x, ly);
			return;
		}
		if (style === "neon") {
			ctx.save();
			ctx.shadowColor = "#22d3ee";
			ctx.shadowBlur = size * 0.45;
			ctx.fillStyle = "#e0fbff";
			ctx.fillText(line, x, ly);
			ctx.fillText(line, x, ly);
			ctx.restore();
			return;
		}
		ctx.lineJoin = "round";
		ctx.lineWidth = size * (style === "clean" ? 0.0 : 0.16);
		ctx.strokeStyle = "#000000";
		ctx.save();
		ctx.shadowColor = "rgba(0,0,0,0.6)";
		ctx.shadowBlur = size * 0.2;
		ctx.shadowOffsetY = size * 0.06;
		if (ctx.lineWidth > 0) ctx.strokeText(line, x, ly);
		ctx.fillStyle = style === "bold-yellow" ? "#ffe14d" : "#ffffff";
		ctx.fillText(line, x, ly);
		ctx.restore();
	});
}

/** Draws the cover into `canvas` (resized to the cover size). */
export function drawCover(canvas: HTMLCanvasElement, frame: CanvasImageSource & { width: number; height: number }, options: CoverOptions) {
	const { width, height } = options.size;
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const crop = coverCrop(frame, { width, height }, options.focusX);
	const pop = Math.max(0, Math.min(1, options.pop));
	ctx.filter = `contrast(${1 + pop * 0.25}) saturate(${1 + pop * 0.5}) brightness(${1 + pop * 0.04})`;
	ctx.drawImage(frame, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
	ctx.filter = "none";

	if (options.vignette > 0) {
		const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.3, width / 2, height / 2, Math.hypot(width, height) / 2);
		g.addColorStop(0, "rgba(0,0,0,0)");
		g.addColorStop(1, `rgba(0,0,0,${0.75 * options.vignette})`);
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, width, height);
	}

	const short = Math.min(width, height);
	const margin = short * 0.06;
	const textWidth = width - margin * 2;
	const maxSize = short * (width >= height ? 0.2 : 0.14);
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	const measure = (text: string, size: number) => {
		ctx.font = `${size}px ${FONT}`;
		return ctx.measureText(text).width;
	};
	const head = layoutHeadline(measure, options.headline.toUpperCase(), textWidth, maxSize);
	ctx.font = `${Math.round(short * 0.055)}px ${SUB_FONT}`;
	const subSize = Math.round(short * 0.055);
	const blockHeight = head.lines.length * head.size * 1.08 + (options.subline.trim() ? subSize * 1.8 : 0);

	if (options.place === "bottom" || options.place === "top") {
		// A soft band behind the words keeps them readable on busy frames.
		const bandHeight = blockHeight + margin * 2.5;
		const top = options.place === "top";
		const g = ctx.createLinearGradient(0, top ? 0 : height - bandHeight, 0, top ? bandHeight : height);
		g.addColorStop(top ? 0 : 1, "rgba(0,0,0,0.55)");
		g.addColorStop(top ? 1 : 0, "rgba(0,0,0,0)");
		ctx.fillStyle = g;
		ctx.fillRect(0, top ? 0 : height - bandHeight, width, bandHeight);
	}

	const startY =
		options.place === "top"
			? margin + head.size * 0.55
			: options.place === "middle"
				? height / 2 - blockHeight / 2 + head.size * 0.55
				: height - margin - blockHeight + head.size * 0.55;
	ctx.font = `${head.size}px ${FONT}`;
	drawLines(ctx, head.lines, head.size, width / 2, startY, options.style);

	if (options.subline.trim()) {
		ctx.font = `600 ${subSize}px ${SUB_FONT}`;
		ctx.direction = ARABIC.test(options.subline) ? "rtl" : "ltr";
		ctx.fillStyle = "#ffffff";
		ctx.save();
		ctx.shadowColor = "rgba(0,0,0,0.8)";
		ctx.shadowBlur = subSize * 0.4;
		ctx.fillText(options.subline.trim(), width / 2, startY + head.lines.length * head.size * 1.08 + subSize * 0.6, textWidth);
		ctx.restore();
	}
}
