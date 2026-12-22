import type { TCanvasSize } from "@/project/types";

export const DEFAULT_CANVAS_PRESETS: TCanvasSize[] = [
	{ width: 1920, height: 1080 },
	{ width: 1080, height: 1920 },
	{ width: 1080, height: 1080 },
	{ width: 1440, height: 1080 },
	{ width: 1080, height: 1350 },
	{ width: 2520, height: 1080 },
];

export const DEFAULT_CANVAS_SIZE: TCanvasSize = { width: 1920, height: 1080 };

/** Longest side a project gets from its first video (4K cinema). */
const MAX_VIDEO_SIDE = 4096;
/** Photos: the short side the project gets, and the longest it may be. */
const PHOTO_SHORT_SIDE = 1080;
const MAX_PHOTO_SIDE = 3840;

/**
 * The project size its first clip suggests: the video's own size, or Full HD
 * in the photo's shape (a phone photo is 12 megapixels, which no phone can
 * encode as video). Always even, as video encoders need.
 */
export function projectSizeForMedia({
	type,
	width,
	height,
}: {
	type: "video" | "image";
	width: number;
	height: number;
}): { width: number; height: number } {
	const long = Math.max(width, height);
	const scale =
		type === "video"
			? Math.min(1, MAX_VIDEO_SIDE / long)
			: Math.min(PHOTO_SHORT_SIDE / Math.min(width, height), MAX_PHOTO_SIDE / long);
	const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
	return { width: even(width), height: even(height) };
}
