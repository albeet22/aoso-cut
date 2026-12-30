import { onNewChip } from "../chip";
import { resolveStickerId } from "@/stickers";
import {
	VisualNode,
	type ResolvedVisualSourceNodeState,
	type VisualNodeParams,
} from "./visual-node";

export interface StickerNodeParams extends VisualNodeParams {
	stickerId: string;
	intrinsicWidth?: number;
	intrinsicHeight?: number;
}

interface CachedStickerSource {
	source: HTMLImageElement | HTMLCanvasElement;
	width: number;
	height: number;
}

const stickerSourceCache = new Map<string, Promise<CachedStickerSource>>();
onNewChip(() => stickerSourceCache.clear());

export function loadStickerSource({
	stickerId,
}: {
	stickerId: string;
}): Promise<CachedStickerSource> {
	const cached = stickerSourceCache.get(stickerId);
	if (cached) return cached;

	const promise = (async (): Promise<CachedStickerSource> => {
		const url = resolveStickerId({
			stickerId,
			options: { width: 200, height: 200 },
		});

		const image = new Image();

		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve();
			image.onerror = () =>
				reject(new Error(`Failed to load sticker: ${stickerId}`));
			image.src = url;
		});

		return rasterizeSticker(image);
	})();

	stickerSourceCache.set(stickerId, promise);
	return promise;
}

export class StickerNode extends VisualNode<
	StickerNodeParams,
	ResolvedVisualSourceNodeState
> {}

/** Longest side, in px, that vector stickers are rasterised at. */
const STICKER_RASTER_SIZE = 1024;

/**
 * Vector stickers (SVG) load at their small natural size and would blur when
 * enlarged, so draw them once at a high resolution. Only the aspect ratio
 * matters for layout, so the bigger bitmap does not change the sticker's size.
 */
function rasterizeSticker(image: HTMLImageElement): CachedStickerSource {
	const w = image.naturalWidth;
	const h = image.naturalHeight;
	const isVector = /\.svg(\?|#|$)/i.test(image.src) || image.src.startsWith("data:image/svg");
	if (!w || !h || !isVector || Math.max(w, h) >= STICKER_RASTER_SIZE || typeof document === "undefined") {
		return { source: image, width: w, height: h };
	}
	const scale = STICKER_RASTER_SIZE / Math.max(w, h);
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(w * scale);
	canvas.height = Math.round(h * scale);
	const ctx = canvas.getContext("2d");
	if (!ctx) return { source: image, width: w, height: h };
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
	return { source: canvas, width: canvas.width, height: canvas.height };
}
