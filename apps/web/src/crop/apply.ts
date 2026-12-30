// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { ChipMap } from "@/services/renderer/chip";
import { type ClipCrop, croppedSize, isCropped } from "./crop";

interface Surface {
	canvases: [OffscreenCanvas | null, OffscreenCanvas | null];
	index: number;
	key: string;
	source: CanvasImageSource | null;
	last: OffscreenCanvas | null;
}

const surfaces = new ChipMap<object, Surface>();

/** What is left of a clip's picture. Two canvases take turns, as the compositor tells pictures apart by identity. */
export function applyCrop({
	owner,
	source,
	width,
	height,
	crop,
	frameKey,
}: {
	owner: object;
	source: CanvasImageSource;
	width: number;
	height: number;
	crop: ClipCrop | undefined;
	frameKey: string | number;
}): CanvasImageSource {
	if (!isCropped(crop) || typeof OffscreenCanvas === "undefined") return source;
	const size = croppedSize({ width, height }, crop);
	const key = `${crop.left}:${crop.top}:${crop.right}:${crop.bottom}|${frameKey}|${width}x${height}`;
	let surface = surfaces.get(owner);
	if (!surface) {
		surface = { canvases: [null, null], index: 0, key: "", source: null, last: null };
		surfaces.set(owner, surface);
	}
	if (surface.last && surface.key === key && surface.source === source) return surface.last;
	surface.index = 1 - surface.index;
	let canvas = surface.canvases[surface.index];
	if (!canvas || canvas.width !== size.width || canvas.height !== size.height) {
		canvas = new OffscreenCanvas(size.width, size.height);
		surface.canvases[surface.index] = canvas;
	}
	const ctx = canvas.getContext("2d");
	if (!ctx) return source;
	ctx.clearRect(0, 0, size.width, size.height);
	ctx.drawImage(source, crop.left * width, crop.top * height, size.width, size.height, 0, 0, size.width, size.height);
	Object.assign(surface, { key, source, last: canvas });
	return canvas;
}
