import { onNewChip } from "../chip";
import { isPhoneLayout } from "@/utils/phone";
import {
	VisualNode,
	type ResolvedVisualSourceNodeState,
	type VisualNodeParams,
} from "./visual-node";

export interface ImageNodeParams extends VisualNodeParams {
	url: string;
	name?: string;
	maxSourceSize?: number;
}

export interface CachedImageSource {
	source: HTMLImageElement | OffscreenCanvas;
	width: number;
	height: number;
}

const imageSourceCache = new Map<string, Promise<CachedImageSource>>();

export function loadImageSource({
	url,
	maxSourceSize,
}: {
	url: string;
	maxSourceSize?: number;
}): Promise<CachedImageSource> {
	const cacheKey = `${url}::${maxSourceSize ?? "full"}`;

	const cached = imageSourceCache.get(cacheKey);
	if (cached) {
		// Last in the line to be let go.
		imageSourceCache.delete(cacheKey);
		imageSourceCache.set(cacheKey, cached);
		return cached;
	}

	const promise = (async (): Promise<CachedImageSource> => {
		const image = new Image();

		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve();
			image.onerror = () => reject(new Error("Image load failed"));
			image.src = url;
		});

		const naturalWidth = image.naturalWidth;
		const naturalHeight = image.naturalHeight;
		const exceedsLimit =
			maxSourceSize &&
			(naturalWidth > maxSourceSize || naturalHeight > maxSourceSize);

		if (exceedsLimit) {
			const scale = Math.min(
				maxSourceSize / naturalWidth,
				maxSourceSize / naturalHeight,
			);
			const scaledWidth = Math.round(naturalWidth * scale);
			const scaledHeight = Math.round(naturalHeight * scale);

			const offscreen = new OffscreenCanvas(scaledWidth, scaledHeight);
			const ctx = offscreen.getContext("2d");

			if (ctx) {
				ctx.imageSmoothingQuality = "high";
				ctx.drawImage(image, 0, 0, scaledWidth, scaledHeight);
				return { source: offscreen, width: scaledWidth, height: scaledHeight };
			}
		}

		return { source: image, width: naturalWidth, height: naturalHeight };
	})();

	imageSourceCache.set(cacheKey, promise);
	void promise.then(
		({ width, height }) => {
			sourceBytes.set(cacheKey, width * height * 4);
			letOldPicturesGo();
		},
		// Tried again in a while: the file may be back by then.
		() => setTimeout(() => imageSourceCache.delete(cacheKey), 5000),
	);
	return promise;
}

onNewChip(() => {
	imageSourceCache.clear();
	sourceBytes.clear();
});

/** Memory the pictures in use take, by cache key. */
const sourceBytes = new Map<string, number>();
const MAX_PICTURE_BYTES = 700 * 1024 * 1024;
const PHONE_MAX_PICTURE_BYTES = 120 * 1024 * 1024;
/** Pictures shown together, at least, whatever their size. */
const FEWEST_PICTURES = 6;

/** A long photo video would otherwise keep every photo in memory until the end. */
function letOldPicturesGo(): void {
	const most = isPhoneLayout() ? PHONE_MAX_PICTURE_BYTES : MAX_PICTURE_BYTES;
	let total = 0;
	for (const key of imageSourceCache.keys()) total += sourceBytes.get(key) ?? 0;
	for (const key of [...imageSourceCache.keys()]) {
		if (total <= most || imageSourceCache.size <= FEWEST_PICTURES) return;
		total -= sourceBytes.get(key) ?? 0;
		sourceBytes.delete(key);
		imageSourceCache.delete(key);
	}
}

export class ImageNode extends VisualNode<
	ImageNodeParams,
	ResolvedVisualSourceNodeState
> {}
