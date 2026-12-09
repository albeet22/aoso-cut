// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Colour histograms of a clip's picture (a few frames, small size). */
import type { MediaAsset } from "@/media/types";
import { videoCache } from "@/services/video-cache/service";
import type { TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { addPixels, emptyHistograms, type Histograms } from "./match";

const WIDTH = 160;

function pixels(source: CanvasImageSource & { width: number; height: number }): Uint8ClampedArray {
	const height = Math.max(1, Math.round((source.height / source.width) * WIDTH));
	const canvas = new OffscreenCanvas(WIDTH, height);
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return new Uint8ClampedArray();
	ctx.drawImage(source, 0, 0, WIDTH, height);
	return ctx.getImageData(0, 0, WIDTH, height).data;
}

export async function clipHistograms(element: TimelineElement, asset: MediaAsset): Promise<Histograms> {
	const hist = emptyHistograms();
	if (asset.type === "image") {
		const bitmap = await createImageBitmap(asset.file);
		addPixels(hist, pixels(bitmap));
		bitmap.close();
		return hist;
	}
	const trimStart = (element as { trimStart?: number }).trimStart ?? 0;
	for (const at of [0.2, 0.5, 0.8]) {
		const seconds = (trimStart + element.duration * at) / TICKS_PER_SECOND;
		const frame = await videoCache.getFrameAt({
			mediaId: asset.id,
			file: asset.file,
			time: seconds,
			streamKey: "color-match",
			maxSize: 320,
		});
		if (frame) addPixels(hist, pixels(frame.canvas));
	}
	return hist;
}
