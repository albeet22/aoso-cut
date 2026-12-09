// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Re-lays a timeline for another frame shape, for exporting several sizes at
 * once. Nothing in the project changes; the exporter gets adjusted copies.
 *
 * - Main-track videos and pictures either fill the new frame (cropping) or
 *   fit inside it (with the background around them).
 * - Everything else keeps its relative place, and its size relative to the
 *   frame's narrower direction, so texts and stickers don't spill off a
 *   narrow vertical frame.
 */
import type { ChannelData, ElementAnimations } from "@/animation/types";
import type { MediaAsset } from "@/media/types";
import type { SceneTracks, TimelineElement, TimelineTrack } from "@/timeline";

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
	if (!VISUAL.has(element.type)) return element;
	const fx = to.width / from.width;
	const fy = to.height / from.height;
	const params: Record<string, unknown> = { ...element.params };
	let animations = element.animations;

	let scaleFactor: number;
	let posX: number;
	let posY: number;
	if (isMain && (element.type === "video" || element.type === "image") && source) {
		const containFrom = Math.min(from.width / source.width, from.height / source.height);
		const containTo = Math.min(to.width / source.width, to.height / source.height);
		scaleFactor = mode === "fill" ? coverRatio(to, source) / coverRatio(from, source) : 1;
		// Offsets (pans, reframes) move with the picture's new on-screen size.
		const shown = (containTo * scaleFactor) / containFrom;
		posX = shown;
		posY = shown;
	} else {
		const narrow = Math.min(fx, fy);
		// Texts are sized from the frame height; the rest from its short side.
		const automatic = element.type === "text" ? fy : Math.min(to.width, to.height) / Math.min(from.width, from.height);
		scaleFactor = narrow / automatic;
		posX = fx;
		posY = fy;
	}
	animations = scaled(element, params, animations, "transform.scaleX", scaleFactor, 1);
	animations = scaled(element, params, animations, "transform.scaleY", scaleFactor, num(element.params["transform.scaleX"], 1));
	animations = scaled(element, params, animations, "transform.positionX", posX, 0);
	animations = scaled(element, params, animations, "transform.positionY", posY, 0);
	return { ...element, params, ...(animations && { animations }) } as TimelineElement;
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
		return asset?.width && asset?.height ? { width: asset.width, height: asset.height } : undefined;
	};
	const adaptTrack = <T extends TimelineTrack>(track: T, isMain: boolean): T =>
		({
			...track,
			elements: (track.elements as TimelineElement[]).map((element) =>
				adaptElement(element, { from, to, mode, isMain, source: sourceOf(element) }),
			),
		}) as T;
	return {
		...tracks,
		main: adaptTrack(tracks.main, true),
		overlay: tracks.overlay.map((track) => adaptTrack(track, false)),
	};
}
