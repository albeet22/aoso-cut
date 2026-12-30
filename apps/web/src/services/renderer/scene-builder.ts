import type { ClipMotion } from "@/motion/definitions";
import { useBatterySaver } from "@/power/battery-saver";
import type { LayerMatte, SceneTracks, TimelineElement, TimelineTrack } from "@/timeline";
import type { MediaAsset } from "@/media/types";
import { RootNode } from "./nodes/root-node";
import { VideoNode } from "./nodes/video-node";
import { ImageNode } from "./nodes/image-node";
import { TextNode } from "./nodes/text-node";
import { StickerNode } from "./nodes/sticker-node";
import { GraphicNode } from "./nodes/graphic-node";
import { ColorNode } from "./nodes/color-node";
import { AnimatedBackgroundNode, BlurBackgroundNode } from "./nodes/blur-background-node";
import { EffectLayerNode } from "./nodes/effect-layer-node";
import type { AnyBaseNode } from "./nodes/base-node";
import type { TBackground, TCanvasSize } from "@/project/types";
import { DEFAULT_BACKGROUND_BLUR_INTENSITY } from "@/background/blur";
import {
	buildTransformFromParams,
	readBlendModeFromParams,
	readOpacityFromParams,
} from "@/rendering";
import { buildTrackTransitions } from "@/transitions/runtime";
import { buildCssFilter } from "@/filters/definitions";
import { getPreviewProxy } from "@/media/proxy";
import { fxLayerFromElement } from "@/fx/layers";
import { hasMovingFilter } from "@/timeline/deep-settings";
import { isPhoneLayout } from "@/utils/phone";
import { CAMERA } from "@/stage/camera";
import type { Edges } from "@/stage/engine";
import { rootOf } from "@/stage/copies";
import { buildRigs } from "@/stage/rig";
import { MAX_SOURCE_SIDE, sourceSideFor } from "./source-size";

const PREVIEW_MAX_IMAGE_SIZE = 2048;
/**
 * Preview decodes video at most this size; exports read it as large as it is shown.
 * 1280 keeps decoding and GPU uploads light while still sharp in the panel.
 */
const PREVIEW_MAX_VIDEO_SIZE = 1280;
/** Phones show a small preview: smaller frames are faster to copy to the GPU. */
const PHONE_PREVIEW_MAX_VIDEO_SIZE = 960;
/** While the battery saver is on. */
const SAVER_PREVIEW_MAX_VIDEO_SIZE = 640;

/** Largest side, in pixels, of video frames decoded for the preview (export is unaffected). */
function previewMaxVideoSize(): number {
	if (typeof window === "undefined") return PREVIEW_MAX_VIDEO_SIZE;
	if (useBatterySaver.getState().active) return SAVER_PREVIEW_MAX_VIDEO_SIZE;
	return isPhoneLayout() ? PHONE_PREVIEW_MAX_VIDEO_SIZE : PREVIEW_MAX_VIDEO_SIZE;
}
/** The blurred background is soft anyway, so it can decode much smaller. */
const PREVIEW_MAX_BACKDROP_SIZE = 480;
const EXPORT_MAX_BACKDROP_SIZE = 960;

function getVisibleSortedElements({ track }: { track: TimelineTrack }) {
	return track.elements
		.filter((element) => !("hidden" in element && element.hidden))
		.slice()
		.sort((a, b) => {
			if (a.startTime !== b.startTime) return a.startTime - b.startTime;
			return a.id.localeCompare(b.id);
		});
}

function readMotionBlur({ params }: TimelineElement): number {
	const value = params.motionBlur;
	return typeof value === "number" && value > 0 ? value : 0;
}

function readEdges({ params }: TimelineElement): Edges | undefined {
	return params.edges === "mirror" || params.edges === "repeat" ? params.edges : undefined;
}

function previewMotion(
	motion: ClipMotion | undefined,
	isPreview: boolean | undefined,
): ClipMotion | undefined {
	return motion && isPreview ? { ...motion, previewHoldStart: true } : motion;
}

function buildTrackNodes({
	tracks,
	carrierTracks,
	mediaMap,
	canvasSize,
	isPreview,
	outputSize,
}: {
	tracks: TimelineTrack[];
	/** The same with the hidden ones: a hidden clip still carries others. */
	carrierTracks: TimelineTrack[];
	mediaMap: Map<string, MediaAsset>;
	canvasSize: TCanvasSize;
	isPreview?: boolean;
	outputSize?: TCanvasSize;
}): AnyBaseNode[] {
	const nodes: AnyBaseNode[] = [];
	const hasCamera = tracks.some((track) => track.elements.some((element) => element.type === "effect" && element.effectType === CAMERA));
	/** For an export: no larger than it is seen. */
	const sideFor = (element: TimelineElement, { width, height }: MediaAsset) =>
		width && height
			? sourceSideFor({ element, source: { width, height }, canvas: canvasSize, output: outputSize ?? canvasSize, hasCamera })
			: undefined;

	// Effect clips (fx engine) apply to every clip on the tracks below them.
	const layersByTrack = tracks.map((track) =>
		getVisibleSortedElements({ track }).flatMap((element) => {
			if (element.type !== "effect") return [];
			const layer = fxLayerFromElement(element);
			return layer ? [layer] : [];
		}),
	);

	const rigFor = buildRigs(carrierTracks);

	const nodesByRoot = new Map<string, AnyBaseNode[]>();
	const cut: Array<{ node: AnyBaseNode; matte: LayerMatte }> = [];

	for (const [trackIndex, track] of tracks.entries()) {
		const rigIndex = carrierTracks.indexOf(track);
		const fxLayers = layersByTrack.slice(trackIndex + 1).flat();
		const elements = getVisibleSortedElements({ track });
		const transitionsById = buildTrackTransitions({ track });

		for (const element of elements) {
			const before = nodes.length;
			addNode(element);
			const node = nodes[before];
			if (!node || element.type === "effect") continue;
			nodesByRoot.set(rootOf(element), [...(nodesByRoot.get(rootOf(element)) ?? []), node]);
			if (element.matte) cut.push({ node, matte: element.matte });
		}

		function addNode(element: TimelineElement) {
			const transitions = transitionsById.get(element.id);
			const inSpace = { rig: rigFor(element, rigIndex), motionBlur: readMotionBlur(element), edges: readEdges(element) };
			if (element.type === "effect" && element.effectType === CAMERA) return;
			if (element.type === "effect") {
				nodes.push(
					new EffectLayerNode({
						effectType: element.effectType,
						effectParams: element.params,
						animations: element.animations,
						timeOffset: element.startTime,
						duration: element.duration,
					}),
				);
				return;
			}

			if (element.type === "video" || element.type === "image") {
				const mediaAsset = mediaMap.get(element.mediaId);
				if (!mediaAsset?.file || !mediaAsset?.url) {
					return;
				}

				if (element.type === "video" && mediaAsset.type === "video") {
					nodes.push(
						new VideoNode({
							...previewSource({ mediaAsset, isPreview }),
							url: mediaAsset.url,
							streamKey: element.id,
							maxDecodeSize: isPreview ? previewMaxVideoSize() : sideFor(element, mediaAsset),
							duration: element.duration,
							timeOffset: element.startTime,
							trimStart: element.trimStart,
							trimEnd: element.trimEnd,
							retime: element.retime,
							transform: buildTransformFromParams({ params: element.params }),
							...inSpace,
							animations: element.animations,
							opacity: readOpacityFromParams({ params: element.params }),
							blendMode: readBlendModeFromParams({ params: element.params }),
							effects: element.effects ?? [],
							masks: element.masks ?? [],
							transitions,
						motion: previewMotion(element.motion, isPreview),
						videoFx: element.videoFx,
						fxLayers,
							colorFilterCss: buildCssFilter(element.colorFilter),
							movingFilter: hasMovingFilter(element.animations) ? { still: element.colorFilter } : undefined,
							grade: element.grade,
							crop: element.crop,
							stabilize: element.stabilize,
							tracking: element.tracking,
							clipStyle: element.clipStyle,
						}),
					);
				}
				if (element.type === "image" && mediaAsset.type === "image") {
					nodes.push(
						new ImageNode({
							url: mediaAsset.url,
							duration: element.duration,
							timeOffset: element.startTime,
							trimStart: element.trimStart,
							trimEnd: element.trimEnd,
							transform: buildTransformFromParams({ params: element.params }),
							...inSpace,
							animations: element.animations,
							opacity: readOpacityFromParams({ params: element.params }),
							blendMode: readBlendModeFromParams({ params: element.params }),
							effects: element.effects ?? [],
							masks: element.masks ?? [],
							transitions,
						motion: previewMotion(element.motion, isPreview),
						videoFx: element.videoFx,
						fxLayers,
							colorFilterCss: buildCssFilter(element.colorFilter),
							movingFilter: hasMovingFilter(element.animations) ? { still: element.colorFilter } : undefined,
							grade: element.grade,
							crop: element.crop,
							clipStyle: element.clipStyle,
							name: mediaAsset.name,
							maxSourceSize: isPreview ? PREVIEW_MAX_IMAGE_SIZE : (sideFor(element, mediaAsset) ?? MAX_SOURCE_SIDE),
						}),
					);
				}
			}

			if (element.type === "text") {
				nodes.push(
					new TextNode({
						...element,
						motion: previewMotion(element.motion, isPreview),
						transform: buildTransformFromParams({ params: element.params }),
						...inSpace,
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						canvasCenter: { x: canvasSize.width / 2, y: canvasSize.height / 2 },
						canvasHeight: canvasSize.height,
						textBaseline: "middle",
						effects: element.effects ?? [],
					}),
				);
			}

			if (element.type === "sticker") {
				nodes.push(
					new StickerNode({
						stickerId: element.stickerId,
						intrinsicWidth: element.intrinsicWidth,
						intrinsicHeight: element.intrinsicHeight,
						duration: element.duration,
						timeOffset: element.startTime,
						trimStart: element.trimStart,
						trimEnd: element.trimEnd,
						transform: buildTransformFromParams({ params: element.params }),
						...inSpace,
						animations: element.animations,
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						effects: element.effects ?? [],
						transitions,
						motion: previewMotion(element.motion, isPreview),
						videoFx: element.videoFx,
						fxLayers,
					}),
				);
			}

			if (element.type === "graphic") {
				nodes.push(
					new GraphicNode({
						definitionId: element.definitionId,
						params: element.params,
						previewHoldStart: !!isPreview,
						duration: element.duration,
						timeOffset: element.startTime,
						trimStart: element.trimStart,
						trimEnd: element.trimEnd,
						transform: buildTransformFromParams({ params: element.params }),
						...inSpace,
						animations: element.animations,
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						effects: element.effects ?? [],
						masks: element.masks ?? [],
						transitions,
						motion: previewMotion(element.motion, isPreview),
						videoFx: element.videoFx,
						fxLayers,
					}),
				);
			}
		}
	}

	for (const { node, matte } of cut) {
		const by = nodesByRoot.get(matte.by) ?? [];
		if (by.length === 0 || by.includes(node)) continue;
		node.cutsWith = { nodes: by, by: matte.from, inverted: matte.inverted ?? false };
		for (const piece of by) piece.onlyCuts = true;
	}

	return nodes;
}

/**
 * The file a video node decodes: in the preview, the lightweight proxy once it
 * is ready (see media/proxy.ts); otherwise, and always for export, the original.
 */
function previewSource({
	mediaAsset,
	isPreview,
}: {
	mediaAsset: MediaAsset;
	isPreview?: boolean;
}): { mediaId: string; file: File } {
	if (isPreview && mediaAsset.type === "video") {
		const proxy = getPreviewProxy({
			mediaId: mediaAsset.id,
			file: mediaAsset.file,
			name: mediaAsset.name,
		});
		if (proxy) return { mediaId: `${mediaAsset.id}#proxy`, file: proxy };
	}
	return { mediaId: mediaAsset.id, file: mediaAsset.file };
}

function buildBlurBackgroundNodes({
	track,
	mediaMap,
	blurIntensity,
	isPreview,
}: {
	track: TimelineTrack | undefined;
	mediaMap: Map<string, MediaAsset>;
	blurIntensity: number;
	isPreview?: boolean;
}): AnyBaseNode[] {
	if (!track) {
		return [];
	}

	const nodes: AnyBaseNode[] = [];
	const elements = getVisibleSortedElements({ track });

	for (const element of elements) {
		if (element.type !== "video" && element.type !== "image") {
			continue;
		}

		const mediaAsset = mediaMap.get(element.mediaId);
		if (
			!mediaAsset?.file ||
			!mediaAsset?.url ||
			(mediaAsset.type !== "video" && mediaAsset.type !== "image")
		) {
			continue;
		}

		nodes.push(
			new BlurBackgroundNode({
				...(mediaAsset.type === "video"
					? previewSource({ mediaAsset, isPreview })
					: { mediaId: mediaAsset.id, file: mediaAsset.file }),
				url: mediaAsset.url,
				mediaType: mediaAsset.type,
				duration: element.duration,
				timeOffset: element.startTime,
				trimStart: element.trimStart,
				trimEnd: element.trimEnd,
				retime: element.type === "video" ? element.retime : undefined,
				blurIntensity,
				crop: element.crop,
				streamKey: `backdrop:${element.id}`,
				maxDecodeSize: isPreview ? PREVIEW_MAX_BACKDROP_SIZE : EXPORT_MAX_BACKDROP_SIZE,
			}),
		);
	}

	return nodes;
}

export type BuildSceneParams = {
	canvasSize: TCanvasSize;
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	duration: number;
	background: TBackground;
	isPreview?: boolean;
	/** Of the video being exported, where it differs from the canvas. */
	outputSize?: TCanvasSize;
};

export function buildScene({
	canvasSize,
	tracks,
	mediaAssets,
	duration,
	background,
	isPreview,
	outputSize,
}: BuildSceneParams) {
	const rootNode = new RootNode({ duration });
	const mediaMap = new Map(mediaAssets.map((m) => [m.id, m]));

	const visibleTracks = [
		...tracks.overlay.filter((track) => !("hidden" in track && track.hidden)),
		...(!tracks.main.hidden ? [tracks.main] : []),
	];
	const orderedTracksBottomToTop = visibleTracks.slice().reverse();
	const mainTrack = tracks.main.hidden ? undefined : tracks.main;

	const allNodes = buildTrackNodes({
		tracks: orderedTracksBottomToTop,
		carrierTracks: [...tracks.overlay, tracks.main].reverse(),
		mediaMap,
		canvasSize,
		isPreview,
		outputSize,
	});

	if (background.type === "blur") {
		const blurNodes = buildBlurBackgroundNodes({
			track: mainTrack,
			mediaMap,
			blurIntensity:
				background.blurIntensity ?? DEFAULT_BACKGROUND_BLUR_INTENSITY,
			isPreview,
		});
		for (const node of blurNodes) {
			rootNode.add(node);
		}
	} else if (background.type === "animated") {
		const node = new AnimatedBackgroundNode({
			mediaId: "",
			url: "",
			file: new File([], "background"),
			mediaType: "image",
			duration,
			timeOffset: 0,
			trimStart: 0,
			trimEnd: 0,
			blurIntensity: 0,
		});
		node.preset = background.preset;
		rootNode.add(node);
	} else if (
		background.type === "color" &&
		background.color !== "transparent"
	) {
		rootNode.add(new ColorNode({ color: background.color }));
	}

	for (const node of allNodes) {
		rootNode.add(node);
	}

	return rootNode;
}
