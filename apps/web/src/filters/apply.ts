// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Applies a clip's colour filter to a frame by drawing it through a canvas
 * with a CSS filter. Two canvases alternate per clip so the compositor, which
 * caches textures by object identity, always sees a new source when the
 * picture changes.
 */
import { ChipMap } from "@/services/renderer/chip";

interface FilterSurface {
	canvases: [OffscreenCanvas | null, OffscreenCanvas | null];
	index: number;
	lastKey: string;
	lastOutput: OffscreenCanvas | null;
}

const surfaces = new ChipMap<object, FilterSurface>();
const sourceIds = new WeakMap<object, number>();
let nextSourceId = 1;

function sourceId(source: object): number {
	let id = sourceIds.get(source);
	if (!id) {
		id = nextSourceId++;
		sourceIds.set(source, id);
	}
	return id;
}

export function applyColorFilter({
	owner,
	source,
	width,
	height,
	css,
	frameKey,
}: {
	/** Stable object per clip (the render node). */
	owner: object;
	source: CanvasImageSource;
	width: number;
	height: number;
	css: string;
	/** Changes whenever the source pixels change (e.g. frame timestamp). */
	frameKey: string | number;
}): CanvasImageSource {
	if (!css || typeof OffscreenCanvas === "undefined") {
		return source;
	}
	let surface = surfaces.get(owner);
	if (!surface) {
		surface = { canvases: [null, null], index: 0, lastKey: "", lastOutput: null };
		surfaces.set(owner, surface);
	}
	const key = `${css}|${sourceId(source as object)}|${frameKey}|${width}x${height}`;
	if (key === surface.lastKey && surface.lastOutput) {
		return surface.lastOutput;
	}

	surface.index = (surface.index + 1) % 2;
	let canvas = surface.canvases[surface.index];
	if (!canvas || canvas.width !== width || canvas.height !== height) {
		canvas = new OffscreenCanvas(Math.max(1, width), Math.max(1, height));
		surface.canvases[surface.index] = canvas;
	}
	const ctx = canvas.getContext("2d");
	if (!ctx) {
		return source;
	}
	ctx.clearRect(0, 0, width, height);
	ctx.filter = css;
	ctx.drawImage(source, 0, 0, width, height);
	ctx.filter = "none";

	surface.lastKey = key;
	surface.lastOutput = canvas;
	return canvas;
}
