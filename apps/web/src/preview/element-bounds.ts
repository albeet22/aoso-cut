import type { SceneTracks, TimelineElement, VisualElement } from "@/timeline";
import type { MediaAsset } from "@/media/types";
import { STICKER_INTRINSIC_SIZE_FALLBACK } from "@/stickers/intrinsic-size";
import { DEFAULT_GRAPHIC_SOURCE_SIZE } from "@/graphics";
import { measureTextElement } from "@/text/measure-element";
import {
	getElementLocalTime,
	resolveAnimationPathValueAtTime,
} from "@/animation";
import { resolveTransformAtTime } from "@/rendering/animation-values";
import { buildTransformFromParams, type Transform } from "@/rendering";
import { croppedSize } from "@/crop/crop";
import { flatTransform, type FrameSize, type Homography, project, slopeAt } from "@/stage/matrix";
import { buildRigs, groundOf, PLAIN_VIEW, seenThrough, type View, viewAt } from "@/stage/rig";
import { isVisualElement } from "@/timeline/element-utils";

export interface ElementBounds {
	cx: number;
	cy: number;
	width: number;
	height: number;
	rotation: number;
	/** The real corners of a layer turned away from the viewer: top left, then round. */
	corners?: Corners;
}

type Point = { x: number; y: number };
type Corners = [Point, Point, Point, Point];

export interface ElementWithBounds {
	trackId: string;
	elementId: string;
	element: TimelineElement;
	bounds: ElementBounds;
	/** Takes the layer's position to the frame, when it is carried, filmed or at a depth. */
	ground: Homography | null;
}

type Rect = { left: number; top: number; width: number; height: number };

function boundsOf(rect: Rect, transform: Transform, frame: FrameSize): ElementBounds {
	const centerX = (rect.left + rect.width / 2) * transform.scaleX;
	const centerY = (rect.top + rect.height / 2) * transform.scaleY;
	const angle = (transform.rotate * Math.PI) / 180;
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	return {
		cx: frame.width / 2 + transform.position.x + centerX * cos - centerY * sin,
		cy: frame.height / 2 + transform.position.y + centerX * sin + centerY * cos,
		width: rect.width * transform.scaleX,
		height: rect.height * transform.scaleY,
		rotation: transform.rotate,
	};
}

/** The same place written with the mirroring the layer itself has, so a handle finds its side. */
function mirroredLike(transform: Transform, own: Transform): Transform {
	if (transform.scaleX < 0 === own.scaleX < 0) return transform;
	const rotate = transform.rotate > 0 ? transform.rotate - 180 : transform.rotate + 180;
	return { ...transform, scaleX: -transform.scaleX, scaleY: -transform.scaleY, rotate };
}

/** Where a layer in space is seen: a box about as large, and its real corners. */
function boundsInSpace({
	rect,
	own,
	view,
	frame,
}: {
	rect: Rect;
	own: Transform;
	view: View;
	frame: FrameSize;
}): ElementBounds | null {
	const h = seenThrough(view, own, frame);
	const flat = flatTransform(h, frame);
	if (flat) return boundsOf(rect, mirroredLike(flat, own), frame);
	const { left, top, width, height } = rect;
	const middle = { x: left + width / 2, y: top + height / 2 };
	const center = project(h, middle.x, middle.y);
	const slope = slopeAt(h, middle.x, middle.y);
	if (!center || !slope) return null;
	const side = own.scaleX < 0 ? -1 : 1;
	const a = project(h, left, top);
	const b = project(h, left + width, top);
	const c = project(h, left + width, top + height);
	const d = project(h, left, top + height);
	return {
		cx: center.x,
		cy: center.y,
		width: side * Math.hypot(slope[0], slope[2]) * width,
		height: (own.scaleY < 0 ? -1 : 1) * Math.hypot(slope[1], slope[3]) * height,
		rotation: (Math.atan2(side * slope[2], side * slope[0]) * 180) / Math.PI,
		...(a && b && c && d && { corners: [a, b, c, d] }),
	};
}

/** The layer's own rectangle, before any transform. */
function getElementRect({
	element,
	canvasSize,
	mediaAsset,
	localTime,
}: {
	element: VisualElement;
	canvasSize: FrameSize;
	mediaAsset?: MediaAsset | null;
	localTime: number;
}): Rect | null {
	if (element.type === "text") {
		const ctx = document.createElement("canvas").getContext("2d");
		if (!ctx) return null;
		return measureTextElement({
			element,
			canvasWidth: canvasSize.width,
			canvasHeight: canvasSize.height,
			localTime,
			ctx,
		}).visualRect;
	}
	const source = sourceSizeOf({ element, canvasSize, mediaAsset });
	const contain = Math.min(canvasSize.width / source.width, canvasSize.height / source.height);
	const width = source.width * contain;
	const height = source.height * contain;
	return { left: -width / 2, top: -height / 2, width, height };
}

function sourceSizeOf({
	element,
	canvasSize,
	mediaAsset,
}: {
	element: Exclude<VisualElement, { type: "text" }>;
	canvasSize: FrameSize;
	mediaAsset?: MediaAsset | null;
}): FrameSize {
	switch (element.type) {
		case "video":
		case "image":
			return croppedSize(
				{ width: mediaAsset?.width ?? canvasSize.width, height: mediaAsset?.height ?? canvasSize.height },
				element.crop,
			);
		case "sticker":
			return {
				width: element.intrinsicWidth ?? STICKER_INTRINSIC_SIZE_FALLBACK,
				height: element.intrinsicHeight ?? STICKER_INTRINSIC_SIZE_FALLBACK,
			};
		case "graphic":
			return { width: DEFAULT_GRAPHIC_SOURCE_SIZE, height: DEFAULT_GRAPHIC_SOURCE_SIZE };
	}
}

/**
 * Bounds policy: bounds reflect base content geometry (text glyphs + background,
 * sticker/image/video content area) and base transform. Post-effect spill (blur,
 * glow) and mask-clipped regions are intentionally excluded — handles manipulate
 * the canonical element geometry, not visual effect output.
 */
export function getElementBounds({
	element,
	canvasSize,
	mediaAsset,
	localTime,
	view,
}: {
	element: TimelineElement;
	canvasSize: { width: number; height: number };
	mediaAsset?: MediaAsset | null;
	localTime: number;
	/** What the layer is carried by and seen through. */
	view?: View;
}): ElementBounds | null {
	if (!isVisualElement(element)) return null;
	if (element.hidden) return null;
	const rect = getElementRect({ element, canvasSize, mediaAsset, localTime });
	if (!rect) return null;
	const own = resolveTransformAtTime({
		baseTransform: buildTransformFromParams({ params: element.params }),
		animations: element.animations,
		localTime,
	});
	return isInSpace(own) || view
		? boundsInSpace({ rect, own, view: view ?? PLAIN_VIEW, frame: canvasSize })
		: boundsOf(rect, own, canvasSize);
}

function isInSpace({ turnX, turnY, depth }: Transform): boolean {
	return Boolean(turnX || turnY || depth);
}

export const ROTATION_HANDLE_OFFSET = 24;

export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type Edge = "right" | "left" | "bottom";

const CORNER_ORDER: Corner[] = ["top-left", "top-right", "bottom-right", "bottom-left"];
const between = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function getCornerPosition({
	bounds,
	corner,
}: {
	bounds: ElementBounds;
	corner: Corner;
}): { x: number; y: number } {
	if (bounds.corners) return bounds.corners[CORNER_ORDER.indexOf(corner)];
	const halfW = bounds.width / 2;
	const halfH = bounds.height / 2;
	const angleRad = (bounds.rotation * Math.PI) / 180;
	const cos = Math.cos(angleRad);
	const sin = Math.sin(angleRad);
	const localX =
		corner === "top-left" || corner === "bottom-left" ? -halfW : halfW;
	const localY =
		corner === "top-left" || corner === "top-right" ? -halfH : halfH;
	return {
		x: bounds.cx + (localX * cos - localY * sin),
		y: bounds.cy + (localX * sin + localY * cos),
	};
}

export function getEdgeHandlePosition({
	bounds,
	edge,
}: {
	bounds: ElementBounds;
	edge: Edge;
}): { x: number; y: number } {
	if (bounds.corners) {
		const [topLeft, topRight, bottomRight, bottomLeft] = bounds.corners;
		if (edge === "right") return between(topRight, bottomRight);
		return edge === "left" ? between(topLeft, bottomLeft) : between(bottomLeft, bottomRight);
	}
	const halfWidth = bounds.width / 2;
	const halfHeight = bounds.height / 2;
	const angleRad = (bounds.rotation * Math.PI) / 180;
	const cos = Math.cos(angleRad);
	const sin = Math.sin(angleRad);
	const localX = edge === "right" ? halfWidth : edge === "left" ? -halfWidth : 0;
	const localY = edge === "bottom" ? halfHeight : 0;
	return {
		x: bounds.cx + (localX * cos - localY * sin),
		y: bounds.cy + (localX * sin + localY * cos),
	};
}

function groundFor({
	element,
	localTime,
	view,
	frame,
}: {
	element: TimelineElement;
	localTime: number;
	view: View | undefined;
	frame: FrameSize;
}): Homography | null {
	const base = element.params["transform.depth"];
	const depth = resolveAnimationPathValueAtTime({
		animations: element.animations,
		propertyPath: "transform.depth",
		localTime,
		fallbackValue: typeof base === "number" ? base : 0,
	});
	return view || depth ? groundOf(view ?? PLAIN_VIEW, depth, frame) : null;
}

export function getVisibleElementsWithBounds({
	tracks,
	currentTime,
	canvasSize,
	mediaAssets,
}: {
	tracks: SceneTracks;
	currentTime: number;
	canvasSize: { width: number; height: number };
	mediaAssets: MediaAsset[];
}): ElementWithBounds[] {
	const mediaMap = new Map(mediaAssets.map((m) => [m.id, m]));
	const carrierTracks = [...tracks.overlay, tracks.main].reverse();
	const rigFor = buildRigs(carrierTracks);
	const orderedTracks = [
		...tracks.overlay.filter((track) => !("hidden" in track && track.hidden)),
		...(!tracks.main.hidden ? [tracks.main] : []),
	].reverse();

	const result: ElementWithBounds[] = [];

	for (const track of orderedTracks) {
		const trackIndex = carrierTracks.indexOf(track);
		const elements = track.elements
			.filter((element) => !("hidden" in element && element.hidden))
			.filter(
				(element) =>
					currentTime >= element.startTime &&
					currentTime < element.startTime + element.duration,
			)
			.slice()
			.sort((a, b) => {
				if (a.startTime !== b.startTime) return a.startTime - b.startTime;
				return a.id.localeCompare(b.id);
			});

		for (const element of elements) {
			const localTime = getElementLocalTime({
				timelineTime: currentTime,
				elementStartTime: element.startTime,
				elementDuration: element.duration,
			});
			const mediaAsset =
				element.type === "video" || element.type === "image"
					? mediaMap.get(element.mediaId)
					: undefined;
			const rig = rigFor(element, trackIndex);
			const view = rig ? viewAt(rig, currentTime, canvasSize) : undefined;
			const bounds = getElementBounds({
				element,
				canvasSize,
				mediaAsset,
				localTime,
				view,
			});
			if (bounds) {
				result.push({
					trackId: track.id,
					elementId: element.id,
					element,
					bounds,
					ground: groundFor({ element, localTime, view, frame: canvasSize }),
				});
			}
		}
	}

	return result;
}
