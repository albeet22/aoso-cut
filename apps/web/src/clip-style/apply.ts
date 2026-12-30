// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Draws a clip's frame with its style (see ./style.ts). */
import { ChipMap } from "@/services/renderer/chip";
import { type ClipStyle, isStyled, styleMetrics } from "./style";

interface Surface {
	canvases: [OffscreenCanvas | null, OffscreenCanvas | null];
	index: number;
	lastKey: string;
	last: { source: CanvasImageSource; width: number; height: number; pad: number } | null;
}

const surfaces = new ChipMap<object, Surface>();
const sourceIds = new WeakMap<object, number>();
let nextId = 1;

function sourceId(source: object): number {
	let id = sourceIds.get(source);
	if (!id) {
		id = nextId++;
		sourceIds.set(source, id);
	}
	return id;
}

export function applyClipStyle({
	owner,
	source,
	width,
	height,
	style,
	frameKey,
}: {
	owner: object;
	source: CanvasImageSource;
	width: number;
	height: number;
	style: ClipStyle | undefined;
	frameKey: string | number;
}): { source: CanvasImageSource; width: number; height: number; pad: number } {
	if (!isStyled(style) || typeof OffscreenCanvas === "undefined" || width < 2 || height < 2) {
		return { source, width, height, pad: 0 };
	}
	const m = styleMetrics(style, width, height);
	const key = `${JSON.stringify(style)}|${sourceId(source as object)}|${frameKey}|${width}x${height}`;
	let surface = surfaces.get(owner);
	if (!surface) {
		surface = { canvases: [null, null], index: 0, lastKey: "", last: null };
		surfaces.set(owner, surface);
	}
	if (surface.lastKey === key && surface.last) return surface.last;

	const outW = Math.round(width + 2 * m.pad);
	const outH = Math.round(height + 2 * m.pad);
	surface.index = (surface.index + 1) % 2;
	let canvas = surface.canvases[surface.index];
	if (!canvas || canvas.width !== outW || canvas.height !== outH) {
		canvas = new OffscreenCanvas(outW, outH);
		surface.canvases[surface.index] = canvas;
	}
	const ctx = canvas.getContext("2d");
	if (!ctx) return { source, width, height, pad: 0 };
	ctx.clearRect(0, 0, outW, outH);
	const x = m.pad;
	const y = m.pad;
	const shape = () => {
		ctx.beginPath();
		ctx.roundRect(x, y, width, height, m.radius);
	};

	if (style.shadow && m.blur + m.distance > 0) {
		ctx.save();
		ctx.shadowColor = `${style.shadowColor}b3`;
		ctx.shadowBlur = m.blur;
		ctx.shadowOffsetY = m.distance;
		ctx.fillStyle = "#000";
		shape();
		ctx.fill();
		ctx.restore();
	}
	ctx.save();
	shape();
	ctx.clip();
	ctx.clearRect(x, y, width, height);
	ctx.drawImage(source, x, y, width, height);
	if (m.border > 0.25) {
		ctx.lineWidth = m.border * 2;
		ctx.strokeStyle = style.borderColor;
		shape();
		ctx.stroke();
	}
	ctx.restore();

	surface.lastKey = key;
	surface.last = { source: canvas, width: outW, height: outH, pad: m.pad };
	return surface.last;
}
