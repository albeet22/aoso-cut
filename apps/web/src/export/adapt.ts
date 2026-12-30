// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Re-lays a timeline for another frame size or shape, for exporting smaller,
 * larger or several shapes at once. Nothing in the project changes; the
 * exporter gets adjusted copies.
 *
 * - Main-track videos and pictures either fill the new frame (cropping) or
 *   fit inside it (with the background around them).
 * - Everything else keeps its relative place, and its size relative to the
 *   frame's narrower direction, so texts and stickers don't spill off a
 *   narrow vertical frame.
 */
import type { ChannelData, ElementAnimations } from "@/animation/types";
import type { MediaAsset } from "@/media/types";
import { croppedSize } from "@/crop/crop";
import type { Mask } from "@/masks/types";
import { CAMERA } from "@/stage/camera";
import { focalLength } from "@/stage/matrix";
import type { SceneTracks, TimelineElement, TimelineTrack } from "@/timeline";
import { maskPath } from "@/timeline/deep-settings";

export type FitMode = "fill" | "fit";
type Size = { width: number; height: number };

const VISUAL = new Set(["video", "image", "text", "sticker", "graphic"]);

function num(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Scale (relative to "contain") at which a picture just fills the frame. */
export function coverRatio(canvas: Size, source: Size): number {
	const contain = Math.min(canvas.width / source.width, canvas.height / source.height);
	const cover = Math.max(canvas.width / source.width, canvas.height / source.height);
	return cover / contain;
}

function scaleChannel(data: ChannelData | undefined, factor: number): ChannelData | undefined {
	if (!data || factor === 1) return data;
	if ("keys" in data && Array.isArray(data.keys)) {
		return {
			...data,
			keys: data.keys.map((key) =>
				typeof key.value === "number"
					? {
							...key,
							value: key.value * factor,
							...("leftHandle" in key && key.leftHandle && { leftHandle: { ...key.leftHandle, dv: key.leftHandle.dv * factor } }),
							...("rightHandle" in key && key.rightHandle && { rightHandle: { ...key.rightHandle, dv: key.rightHandle.dv * factor } }),
						}
					: key,
			),
		} as ChannelData;
	}
	const out: Record<string, unknown> = {};
	for (const [component, channel] of Object.entries(data)) {
		out[component] = scaleChannel(channel as ChannelData | undefined, factor);
	}
	return out as ChannelData;
}

/** Multiplies a param and its keyframes. */
function scaled(
	element: TimelineElement,
	params: Record<string, unknown>,
	animations: ElementAnimations | undefined,
	path: string,
	factor: number,
	fallback: number,
) {
	if (factor === 1) return animations;
	params[path] = num(element.params[path], fallback) * factor;
	if (animations?.[path]) {
		return { ...animations, [path]: scaleChannel(animations[path], factor) };
	}
	return animations;
}

export function adaptElement(
	element: TimelineElement,
	{
		from,
		to,
		mode,
		isMain,
		source,
	}: { from: Size; to: Size; mode: FitMode; isMain: boolean; source?: Size },
): TimelineElement {
	const isCamera = element.type === "effect" && element.effectType === CAMERA;
	if (!VISUAL.has(element.type) && !isCamera) return element;
	const params: Record<string, unknown> = { ...element.params };
	let animations = element.animations;
	// Depths are measured by how far away the viewer stands.
	const far = focalLength(to) / focalLength(from);
	if (isCamera) {
		for (const [path, factor] of [
			["camera.x", to.width / from.width],
			["camera.y", to.height / from.height],
			["camera.dolly", far],
			["camera.focus", far],
		] as const) {
			animations = scaled(element, params, animations, path, factor, 0);
		}
		return { ...element, params, ...(animations && { animations }) } as TimelineElement;
	}
	const { scaleFactor, posX, posY } = factorsFor(element, { from, to, mode, isMain, source });
	if (element.params["transform.depth"] !== undefined) {
		animations = scaled(element, params, animations, "transform.depth", far, 0);
	}
	animations = scaled(element, params, animations, "transform.scaleX", scaleFactor, 1);
	animations = scaled(element, params, animations, "transform.scaleY", scaleFactor, num(element.params["transform.scaleX"], 1));
	animations = scaled(element, params, animations, "transform.positionX", posX, 0);
	animations = scaled(element, params, animations, "transform.positionY", posY, 0);
	if (element.type === "text") {
		// In pixels, where the letters follow the frame's height.
		animations = scaled(element, params, animations, "letterSpacing", to.height / from.height, 0);
	}
	const masks = "masks" in element ? element.masks : undefined;
	const pixels = Math.min(to.width, to.height) / Math.min(from.width, from.height);
	if (!masks?.length || pixels === 1) return { ...element, params, ...(animations && { animations }) } as TimelineElement;
	for (const { id } of masks) {
		for (const key of MASK_PIXELS) {
			const path = maskPath(id, key);
			if (animations?.[path]) animations = { ...animations, [path]: scaleChannel(animations[path], pixels) };
		}
	}
	return { ...element, params, masks: masks.map((mask) => scaledMask(mask, pixels)), ...(animations && { animations }) } as TimelineElement;
}

/** What masks measure in the frame's own pixels. */
const MASK_PIXELS = ["feather", "strokeWidth", "letterSpacing"];

function scaledMask(mask: Mask, factor: number): Mask {
	const params = { ...mask.params } as Record<string, unknown>;
	for (const key of MASK_PIXELS) if (typeof params[key] === "number") params[key] = (params[key] as number) * factor;
	return { ...mask, params } as unknown as Mask;
}

/** How a clip's size and place change with the frame. */
function factorsFor(
	element: TimelineElement,
	{ from, to, mode, isMain, source }: { from: Size; to: Size; mode: FitMode; isMain: boolean; source?: Size },
): { scaleFactor: number; posX: number; posY: number } {
	const fx = to.width / from.width;
	const fy = to.height / from.height;
	if (isMain && (element.type === "video" || element.type === "image") && source) {
		const containFrom = Math.min(from.width / source.width, from.height / source.height);
		const containTo = Math.min(to.width / source.width, to.height / source.height);
		const scaleFactor = mode === "fill" ? coverRatio(to, source) / coverRatio(from, source) : 1;
		// Offsets (pans, reframes) move with the picture's new on-screen size.
		const shown = (containTo * scaleFactor) / containFrom;
		return { scaleFactor, posX: shown, posY: shown };
	}
	const narrow = Math.min(fx, fy);
	// Texts are sized from the frame height; the rest from its short side.
	const automatic = element.type === "text" ? fy : Math.min(to.width, to.height) / Math.min(from.width, from.height);
	return { scaleFactor: narrow / automatic, posX: fx, posY: fy };
}

export function adaptTracks({
	tracks,
	mediaAssets,
	from,
	to,
	mode,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	from: Size;
	to: Size;
	mode: FitMode;
}): SceneTracks {
	if (from.width === to.width && from.height === to.height) return tracks;
	const sourceOf = (element: TimelineElement): Size | undefined => {
		if (element.type !== "video" && element.type !== "image") return undefined;
		const asset = mediaAssets.find((a) => a.id === element.mediaId);
		return asset?.width && asset?.height ? croppedSize({ width: asset.width, height: asset.height }, element.crop) : undefined;
	};
	const carriers = new Map<string, { element: TimelineElement; isMain: boolean }>();
	for (const track of [tracks.main, ...tracks.overlay]) {
		for (const element of track.elements as TimelineElement[]) carriers.set(element.id, { element, isMain: track === tracks.main });
	}
	/** Where the carrier was when they were joined, in the new frame. */
	const adaptLink = (element: TimelineElement): TimelineElement => {
		const by = element.link && carriers.get(element.link.to);
		if (!element.link || !by) return element;
		const { scaleFactor, posX, posY } = factorsFor(by.element, { from, to, mode, isMain: by.isMain, source: sourceOf(by.element) });
		const factors = [scaleFactor, scaleFactor, 1, posX, scaleFactor, scaleFactor, 1, posY, scaleFactor, scaleFactor, 1, focalLength(to) / focalLength(from)];
		return { ...element, link: { ...element.link, at: element.link.at.map((value, i) => value * factors[i]) } };
	};
	const adaptTrack = <T extends TimelineTrack>(track: T, isMain: boolean): T =>
		({
			...track,
			elements: (track.elements as TimelineElement[]).map((element) =>
				adaptLink(adaptElement(element, { from, to, mode, isMain, source: sourceOf(element) })),
			),
		}) as T;
	return {
		...tracks,
		main: adaptTrack(tracks.main, true),
		overlay: tracks.overlay.map((track) => adaptTrack(track, false)),
	};
}
