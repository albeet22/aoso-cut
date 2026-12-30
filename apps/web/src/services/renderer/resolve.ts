import { measureSpanAsync } from "@/diagnostics/render-perf";
import { placeFollowingRegions } from "@/tracking/privacy";
import { mediaTimeToSeconds, roundMediaTime, TICKS_PER_SECOND } from "@/wasm";
import { getElementLocalTime, resolveAnimationPathValueAtTime } from "@/animation";
import { resolveEffectParamsAtTime } from "@/animation/effect-param-channel";
import {
	buildGaussianBlurPasses,
	intensityToSigma,
} from "@/effects/definitions/blur";
import { effectsRegistry, resolveEffectPasses } from "@/effects";
import type { Effect, EffectPass } from "@/effects/types";
import { getSourceTimeAtClipTime } from "@/retime";
import { blendFrames, blendWeight, shouldBlend } from "./frame-blend";
import { isMotionPreviewPaused } from "@/motion/runtime";
import {
	DEFAULT_GRAPHIC_SOURCE_SIZE,
	GRAPHIC_TIME_PARAM,
	GRAPHIC_TIMELINE_TIME_PARAM,
	GRAPHIC_DURATION_PARAM,
	getGraphicDefinition,
	resolveGraphicElementParamsAtTime,
} from "@/graphics";
import {
	buildTextBackgroundFromElement,
	getTextMeasurementContext,
	measureTextElement,
} from "@/text/measure-element";
import { resolveColorAtTime, resolveOpacityAtTime } from "@/animation/values";
import { resolveTransformAtTime } from "@/rendering/animation-values";
import { videoCache } from "@/services/video-cache/service";
import { mergeFrames, resolveClipTransition } from "@/transitions/runtime";
import { fillsFrame } from "@/transitions/gaps";
import { applyColorFilter } from "@/filters/apply";
import { buildCssFilter } from "@/filters/definitions";
import { isFilling } from "@/stage/camera";
import { filterAt, fxAt, masksAt, styleAt } from "@/timeline/deep-settings";
import { resolveMotionFrame } from "@/motion/runtime";
import { isTurned, withFrame } from "@/transitions/apply";
import { isSeenFromBehind, placementOf, slopeAt } from "@/stage/matrix";
import { type Flight, placeLayer } from "@/stage/place";
import type { Transform } from "@/rendering";
import { revealFrame } from "@/text/reveal";
import { activeFx, applyClipFx } from "@/fx/engine";
import { applyCrop } from "@/crop/apply";
import { type ClipCrop, croppedSize, isCropped } from "@/crop/crop";
import { applyGrade } from "@/grade/apply";
import { applyClipStyle } from "@/clip-style/apply";
import { getAnimatedBackground } from "@/background/animated/presets";
import { paddedScaleFix } from "@/clip-style/style";
import { sampleAt } from "@/tracking/core";
import type { StabilizeData } from "@/tracking/types";
import { combineFx } from "@/fx/layers";
import type { CanvasRenderer } from "./canvas-renderer";
import { ChipMap } from "./chip";
import { noteUnreadable } from "./problems";
import type { AnyBaseNode } from "./nodes/base-node";
import {
	BlurBackgroundNode,
	AnimatedBackgroundNode,
	type BackdropSource,
	type ResolvedBlurBackgroundNodeState,
} from "./nodes/blur-background-node";
import {
	EffectLayerNode,
	type ResolvedEffectLayerNodeState,
} from "./nodes/effect-layer-node";
import {
	GraphicNode,
	type ResolvedGraphicNodeState,
} from "./nodes/graphic-node";
import { ImageNode, loadImageSource } from "./nodes/image-node";
import { StickerNode, loadStickerSource } from "./nodes/sticker-node";
import { TextNode, type ResolvedTextNodeState, type TextSheet } from "./nodes/text-node";
import { VideoNode } from "./nodes/video-node";
import type {
	ResolvedVisualNodeState,
	ResolvedVisualSourceNodeState,
	VisualNodeParams,
} from "./nodes/visual-node";

type ResolveContext = {
	renderer: CanvasRenderer;
	time: number;
};

export async function resolveRenderTree({
	node,
	renderer,
	time,
}: {
	node: AnyBaseNode;
	renderer: CanvasRenderer;
	time: number;
}): Promise<void> {
	await resolveNode({
		node,
		context: {
			renderer,
			time,
		},
	});
}

async function resolveNode({
	node,
	context,
}: {
	node: AnyBaseNode;
	context: ResolveContext;
}): Promise<void> {
	try {
		await resolveOwn({ node, context });
	} catch (error) {
		// One clip that can't be drawn doesn't end a whole export: it is left out, and named.
		console.warn("A clip couldn't be prepared:", error);
		(node as { resolved?: unknown }).resolved = null;
		const { name } = node.params as { name?: string };
		if (name) noteUnreadable(name);
	}

	await Promise.all(
		node.children.map((child) => resolveNode({ node: child, context })),
	);
}

async function resolveOwn({
	node,
	context,
}: {
	node: AnyBaseNode;
	context: ResolveContext;
}): Promise<void> {
	if (node instanceof VideoNode) {
		node.resolved = await resolveVideoNode({ node, context });
	} else if (node instanceof ImageNode) {
		node.resolved = await resolveImageNode({ node, context });
	} else if (node instanceof StickerNode) {
		node.resolved = await resolveStickerNode({ node, context });
	} else if (node instanceof GraphicNode) {
		node.resolved = resolveGraphicNode({ node, context });
	} else if (node instanceof TextNode) {
		node.resolved = resolveTextNode({ node, context });
	} else if (node instanceof AnimatedBackgroundNode) {
		node.resolved = resolveAnimatedBackgroundNode({ node, context });
	} else if (node instanceof BlurBackgroundNode) {
		node.resolved = await resolveBlurBackgroundNode({ node, context });
	} else if (node instanceof EffectLayerNode) {
		node.resolved = resolveEffectLayerNode({ node, context });
	}
}

function resolveEffectPassGroups({
	effects,
	animations,
	localTime,
	width,
	height,
}: {
	effects: Effect[] | undefined;
	animations: VisualNodeParams["animations"];
	localTime: number;
	width: number;
	height: number;
}): EffectPass[][] {
	return (effects ?? [])
		.filter((effect) => effect.enabled)
		.map((effect) => {
			const resolvedParams = resolveEffectParamsAtTime({
				effectId: effect.id,
				params: effect.params,
				animations,
				localTime,
			});
			const definition = effectsRegistry.get(effect.type);
			return resolveEffectPasses({
				definition,
				effectParams: resolvedParams,
				width,
				height,
			});
		});
}

function resolveVisualState({
	params,
	context,
	sourceWidth,
	sourceHeight,
	steady,
}: {
	params: VisualNodeParams;
	context: ResolveContext;
	sourceWidth: number;
	sourceHeight: number;
	/** Cancels camera shake. */
	steady?: (transform: Transform) => Transform;
}): ResolvedVisualNodeState | null {
	const now = clipFrameAt(params, context.time);
	if (!now) {
		return null;
	}
	const { state, frame } = now;
	const isGone = frame !== null && (frame.opacity ?? 1) <= 0.001;
	if (isGone && state.behind === 0) {
		return null;
	}

	const localTime = getElementLocalTime({
		timelineTime: params.timeOffset + state.clipTime,
		elementStartTime: params.timeOffset,
		elementDuration: params.duration,
	});
	const { width, height } = context.renderer;
	const baseTransform = resolveTransformAtTime({
		baseTransform: params.transform,
		animations: params.animations,
		localTime,
	});
	// A clip that fills the frame turns in space together with the frame.
	const plane = planeOf({ width: sourceWidth, height: sourceHeight }, context.renderer);
	const isCard =
		state.frame !== null &&
		isTurned(state.frame) &&
		fillsFrame({
			transform: baseTransform,
			width: Math.abs(plane.width * baseTransform.scaleX),
			height: Math.abs(plane.height * baseTransform.scaleY),
			canvas: context.renderer,
		});
	const moved = withFrame({ transform: baseTransform, frame: isCard ? now.motionFrame : frame, width, height });
	const own = steady ? steady(moved) : moved;
	const opacity =
		resolveOpacityAtTime({
			baseOpacity: params.opacity,
			animations: params.animations,
			localTime,
		}) * (frame?.opacity ?? 1);
	const containScale = Math.min(
		context.renderer.width / sourceWidth,
		context.renderer.height / sourceHeight,
	);
	const fills =
		state.behind > 0 &&
		opacity >= 0.99 * (frame?.opacity ?? 1) &&
		(params.masks ?? []).length === 0 &&
		(params.blendMode ?? "normal") === "normal" &&
		!params.clipStyle &&
		fillsFrame({
			transform: baseTransform,
			width: Math.abs(sourceWidth * containScale * baseTransform.scaleX),
			height: Math.abs(sourceHeight * containScale * baseTransform.scaleY),
			canvas: context.renderer,
		});
	if (isGone && !fills) {
		return null;
	}
	// A camera that moves would show where the picture ends.
	const edges =
		params.edges ??
		(isFilling(params.rig, context.time) &&
		fillsFrame({
			transform: baseTransform,
			width: Math.abs(plane.width * baseTransform.scaleX),
			height: Math.abs(plane.height * baseTransform.scaleY),
			canvas: context.renderer,
		})
			? "mirror"
			: undefined);
	const placed = placeLayer({
		rig: params.rig,
		own,
		transformAt: (time) => {
			const then = clipFrameAt(params, time);
			if (!then) return null;
			const transform = withFrame({
				transform: resolveTransformAtTime({
					baseTransform: params.transform,
					animations: params.animations,
					localTime: then.state.clipTime,
				}),
				frame: isCard ? then.motionFrame : then.frame,
				width,
				height,
			});
			return steady ? steady(transform) : transform;
		},
		motionBlur: params.motionBlur ?? 0,
		time: context.time,
		frameTicks: frameTicksOf(context.renderer),
		frame: { width, height },
		plane,
		always: edges !== undefined,
		...(isCard && {
			cardAt: (time) =>
				placementOf(
					withFrame({ transform: PLAIN_TRANSFORM, frame: clipFrameAt(params, time)?.state.frame ?? state.frame, width, height }),
				),
		}),
	});
	if (placed === null) return null;
	const middle = placed?.flight?.flight[placed.flight.flight.length >> 1];
	const hidesBack = frame?.oneSided === true && middle !== undefined && isSeenFromBehind(middle, own.scaleX * own.scaleY < 0);
	const transform = placed?.transform ?? own;
	const effectWidth = Math.round(
		Math.abs(sourceWidth * containScale * transform.scaleX),
	);
	const effectHeight = Math.round(
		Math.abs(sourceHeight * containScale * transform.scaleY),
	);

	const effectPasses = resolveEffectPassGroups({
		effects: params.effects,
		animations: params.animations,
		localTime,
		width: effectWidth,
		height: effectHeight,
	});
	const blurX = (frame?.blurX ?? 0) * (context.renderer.width / 1920);
	const blurY = (frame?.blurY ?? 0) * (context.renderer.height / 1080);
	if (blurX > 0.05 || blurY > 0.05) {
		effectPasses.push(buildGaussianBlurPasses({ sigmaX: blurX, sigmaY: blurY }));
	}

	return {
		localTime,
		transform,
		opacity: hidesBack ? 0 : opacity,
		effectPasses,
		transition: frame,
		behind: fills ? state.behind : 0,
		masks: masksAt(params.masks, params.animations, localTime),
		edges,
		flight: placed?.flight,
		plane,
	};
}

const PLAIN_TRANSFORM: Transform = { scaleX: 1, scaleY: 1, rotate: 0, position: { x: 0, y: 0 } };

/** What transitions and clip animations do to a clip at `time`, or null outside its time. */
function clipFrameAt(params: VisualNodeParams, time: number) {
	const state = resolveClipTransition({
		time,
		timeOffset: params.timeOffset,
		duration: params.duration,
		sides: params.transitions,
	});
	if (!state) return null;
	const motionFrame = resolveMotionFrame({
		motion: params.motion,
		clipTime: state.clipTime,
		duration: params.duration,
	});
	return {
		state,
		motionFrame,
		frame: state.frame && motionFrame ? mergeFrames(state.frame, motionFrame) : (state.frame ?? motionFrame),
	};
}

function filterCssAt({ colorFilterCss, movingFilter, animations }: VisualNodeParams, localTime: number): string {
	return movingFilter ? buildCssFilter(filterAt(movingFilter.still, animations, localTime)) : (colorFilterCss ?? "");
}

function frameTicksOf({ fps }: CanvasRenderer): number {
	const rate = fps ? fps.numerator / fps.denominator : 30;
	return TICKS_PER_SECOND / (rate > 0 && Number.isFinite(rate) ? rate : 30);
}

async function resolveVideoNode({
	node,
	context,
}: {
	node: VideoNode;
	context: ResolveContext;
}): Promise<ResolvedVisualSourceNodeState | null> {
	const transitionState = resolveClipTransition({
		time: context.time,
		timeOffset: node.params.timeOffset,
		duration: node.params.duration,
		sides: node.params.transitions,
	});
	if (!transitionState) {
		return null;
	}
	if ((transitionState.frame?.opacity ?? 1) <= 0.001 && transitionState.behind === 0) {
		return null;
	}
	const clipTime = transitionState.clipTime;

	const sourceTimeTicks =
		node.params.trimStart +
		getSourceTimeAtClipTime({
			clipTime,
			retime: node.params.retime,
		});
	const sourceSeconds = mediaTimeToSeconds({ time: roundMediaTime({ time: sourceTimeTicks }) });
	const frameRequest = {
		mediaId: node.params.mediaId,
		file: node.params.file,
		time: sourceSeconds,
		streamKey: node.params.streamKey,
		maxSize: node.params.maxDecodeSize,
	};
	// Slow motion: mix with the next frame so the picture glides instead of stuttering.
	let blend: { next: { canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number }; weight: number } | null = null;
	let frame;
	if (shouldBlend(node.params.retime, clipTime)) {
		const pair = await videoCache.getFramePairAt(frameRequest);
		frame = pair?.frame ?? null;
		if (pair?.next) {
			const weight = blendWeight(sourceSeconds, pair.frame.timestamp, pair.next.timestamp);
			if (weight > 0.03 && weight < 0.97) blend = { next: pair.next, weight: Math.round(weight * 32) / 32 };
		}
	} else {
		frame = await measureSpanAsync({ name: "decode", fn: () => videoCache.getFrameAt(frameRequest) });
	}
	if (!frame) {
		return null;
	}
	if (blend) {
		const mixed = blendFrames(node, frame.canvas, blend.next.canvas, blend.weight);
		frame = { ...frame, canvas: mixed as unknown as typeof frame.canvas, timestamp: frame.timestamp + blend.weight * 1e-4 };
	}

	const { stabilize, crop } = node.params;
	const left = croppedSize(frame.canvas, crop);
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: left.width,
		sourceHeight: left.height,
		steady: stabilize
			? (transform) =>
					stabilizeTransform({
						transform,
						data: stabilize,
						sourceSeconds: sourceTimeTicks / TICKS_PER_SECOND,
						source: frame.canvas,
						contain: Math.min(context.renderer.width / left.width, context.renderer.height / left.height),
					})
			: undefined,
	});
	if (!visualState) {
		return null;
	}

	return withClipStyle({
		node,
		context,
		frameKey: frame.timestamp,
		state: {
		...visualState,
		source: applyClipFx({
			owner: node,
			source: applyGrade({
				owner: node,
				source: applyColorFilter({
					owner: node,
					source: frame.canvas,
					width: frame.canvas.width,
					height: frame.canvas.height,
					css: filterCssAt(node.params, visualState.localTime),
					frameKey: frame.timestamp,
				}),
				width: frame.canvas.width,
				height: frame.canvas.height,
				grade: node.params.grade,
				frameKey: frame.timestamp,
			}),
			width: frame.canvas.width,
			height: frame.canvas.height,
			fx: combineFx({
				clipFx: placeFollowingRegions(fxAt(node.params.videoFx, node.params.animations, visualState.localTime), node.params.tracking, sourceSeconds),
				layers: node.params.fxLayers,
				time: context.time,
			}),
			time: visualState.localTime / TICKS_PER_SECOND,
			frameKey: frame.timestamp,
		}),
		sourceWidth: frame.canvas.width,
		sourceHeight: frame.canvas.height,
		},
	});
}

async function resolveImageNode({
	node,
	context,
}: {
	node: ImageNode;
	context: ResolveContext;
}): Promise<ResolvedVisualSourceNodeState | null> {
	const source = await loadImageSource({
		url: node.params.url,
		maxSourceSize: node.params.maxSourceSize,
	}).catch(() => null);
	// A picture that can't be opened is left out; the rest is drawn.
	if (!source) {
		noteUnreadable(node.params.name ?? "");
		return null;
	}
	const left = croppedSize(source, node.params.crop);
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: left.width,
		sourceHeight: left.height,
	});
	if (!visualState) {
		return null;
	}

	return withClipStyle({
		node,
		context,
		frameKey: 0,
		state: {
		...visualState,
		source: applyClipFx({
			owner: node,
			source: applyGrade({
				owner: node,
				source: applyColorFilter({
					owner: node,
					source: source.source,
					width: source.width,
					height: source.height,
					css: filterCssAt(node.params, visualState.localTime),
					frameKey: 0,
				}),
				width: source.width,
				height: source.height,
				grade: node.params.grade,
				frameKey: 0,
			}),
			width: source.width,
			height: source.height,
			fx: combineFx({ clipFx: fxAt(node.params.videoFx, node.params.animations, visualState.localTime), layers: node.params.fxLayers, time: context.time }),
			time: visualState.localTime / TICKS_PER_SECOND,
			frameKey: 0,
		}),
		sourceWidth: source.width,
		sourceHeight: source.height,
		},
	});
}

async function resolveStickerNode({
	node,
	context,
}: {
	node: StickerNode;
	context: ResolveContext;
}): Promise<ResolvedVisualSourceNodeState | null> {
	const source = await loadStickerSource({ stickerId: node.params.stickerId }).catch(() => null);
	if (!source) {
		noteUnreadable(node.params.stickerId);
		return null;
	}
	// Layout only depends on aspect ratio, so use the bitmap's real size.
	const sourceWidth = source.width || node.params.intrinsicWidth || 1;
	const sourceHeight = source.height || node.params.intrinsicHeight || 1;
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth,
		sourceHeight,
	});
	if (!visualState) {
		return null;
	}

	return {
		...visualState,
		source: applyClipFx({
			owner: node,
			source: source.source,
			width: Math.round(source.width),
			height: Math.round(source.height),
			fx: combineFx({ clipFx: fxAt(node.params.videoFx, node.params.animations, visualState.localTime), layers: node.params.fxLayers, time: context.time }),
			time: visualState.localTime / TICKS_PER_SECOND,
			frameKey: 0,
		}),
		sourceWidth,
		sourceHeight,
	};
}

function resolveGraphicNode({
	node,
	context,
}: {
	node: GraphicNode;
	context: ResolveContext;
}): ResolvedGraphicNodeState | null {
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: DEFAULT_GRAPHIC_SOURCE_SIZE,
		sourceHeight: DEFAULT_GRAPHIC_SOURCE_SIZE,
	});
	if (!visualState) {
		return null;
	}

	const resolvedParams = resolveGraphicElementParamsAtTime({
		element: node.params,
		localTime: visualState.localTime,
	});
	const seconds = visualState.localTime / TICKS_PER_SECOND;
	// A just-drawn arrow would be invisible on its first frame; while the
	// preview is paused there, show it finished (as motions do).
	const holdStart = node.params.previewHoldStart && isMotionPreviewPaused() && seconds < 1 / 120;
	const definition = getGraphicDefinition({ definitionId: node.params.definitionId });
	if (definition.animated && !holdStart) {
		resolvedParams[GRAPHIC_TIME_PARAM] = Math.round(seconds * 1000) / 1000;
		resolvedParams[GRAPHIC_TIMELINE_TIME_PARAM] =
			Math.round(((node.params.timeOffset + visualState.localTime) / TICKS_PER_SECOND) * 1000) / 1000;
	}
	if (definition.animated) {
		resolvedParams[GRAPHIC_DURATION_PARAM] = Math.round((node.params.duration / TICKS_PER_SECOND) * 1000) / 1000;
	}
	// Its own shape, not the one a transition squashes it to.
	const { scaleX, scaleY } = resolveTransformAtTime({
		baseTransform: node.params.transform,
		animations: node.params.animations,
		localTime: visualState.localTime,
	});
	return { ...visualState, resolvedParams, aspect: Math.abs(scaleX / scaleY) || 1 };
}

function resolveTextNode({
	node,
	context,
}: {
	node: TextNode;
	context: ResolveContext;
}): ResolvedTextNodeState | null {
	if (
		context.time < node.params.startTime ||
		context.time >= node.params.startTime + node.params.duration
	) {
		return null;
	}

	const localTime = getElementLocalTime({
		timelineTime: context.time,
		elementStartTime: node.params.startTime,
		elementDuration: node.params.duration,
	});
	const background = buildTextBackgroundFromElement({ element: node.params });
	const motionFrame = resolveMotionFrame({
		motion: node.params.motion,
		clipTime: context.time - node.params.startTime,
		duration: node.params.duration,
	});
	if (motionFrame && (motionFrame.opacity ?? 1) <= 0.001) {
		return null;
	}
	const textEffectPasses = resolveEffectPassGroups({
		effects: node.params.effects,
		animations: node.params.animations,
		localTime,
		width: context.renderer.width,
		height: context.renderer.height,
	});
	const textBlurX = (motionFrame?.blurX ?? 0) * (context.renderer.width / 1920);
	const textBlurY = (motionFrame?.blurY ?? 0) * (context.renderer.height / 1080);
	if (textBlurX > 0.05 || textBlurY > 0.05) {
		textEffectPasses.push(buildGaussianBlurPasses({ sigmaX: textBlurX, sigmaY: textBlurY }));
	}

	const measuredText = measureTextElement({
		element: node.params,
		canvasWidth: node.params.canvasCenter.x * 2,
		canvasHeight: node.params.canvasHeight,
		localTime,
		ctx: getTextMeasurementContext(),
	});
	const { width, height } = context.renderer;
	const transformAt = (time: number) => {
		const clipTime = time - node.params.startTime;
		if (clipTime < 0 || clipTime >= node.params.duration) return null;
		return withFrame({
			transform: resolveTransformAtTime({
				baseTransform: node.params.transform,
				animations: node.params.animations,
				localTime: clipTime,
			}),
			frame: resolveMotionFrame({ motion: node.params.motion, clipTime, duration: node.params.duration }),
			width,
			height,
		});
	};
	const own = withFrame({
		transform: resolveTransformAtTime({
			baseTransform: node.params.transform,
			animations: node.params.animations,
			localTime,
		}),
		frame: motionFrame,
		width,
		height,
	});
	const fx = activeFx(fxAt(node.params.videoFx, node.params.animations, localTime));
	const { visualRect } = measuredText;
	const middle = { x: visualRect.left + visualRect.width / 2, y: visualRect.top + visualRect.height / 2 };
	const placed = placeLayer({
		rig: node.params.rig,
		own,
		transformAt,
		motionBlur: node.params.motionBlur ?? 0,
		time: context.time,
		frameTicks: frameTicksOf(context.renderer),
		frame: { width, height },
		plane: visualRect,
		middle,
		always: fx.length > 0,
	});
	if (placed === null) return null;

	return {
		transform: placed?.transform ?? own,
		...(placed?.flight && {
			flight: placed.flight,
			sheet: sheetFor({ measuredText, middle, flight: placed.flight }),
			...(fx.length > 0 && { fx, seconds: localTime / TICKS_PER_SECOND }),
		}),
		opacity:
			resolveOpacityAtTime({
				baseOpacity: node.params.opacity,
				animations: node.params.animations,
				localTime,
			}) * (motionFrame?.opacity ?? 1),
		textColor: resolveColorAtTime({
			baseColor:
				typeof node.params.params.color === "string"
					? node.params.params.color
					: "#ffffff",
			animations: node.params.animations,
			propertyPath: "color",
			localTime,
		}),
		backgroundColor: resolveColorAtTime({
			baseColor: background.color,
			animations: node.params.animations,
			propertyPath: "background.color",
			localTime,
		}),
		effectPasses: textEffectPasses,
		measuredText,
		reveal: revealFrame({
			reveal: node.params.textReveal,
			content: String(node.params.params.content ?? ""),
			localTime: (context.time - node.params.startTime) / TICKS_PER_SECOND,
			duration: node.params.duration / TICKS_PER_SECOND,
		}),
		letters: node.params.letterAnim
			? {
					anim: node.params.letterAnim,
					time: (context.time - node.params.startTime) / TICKS_PER_SECOND,
					duration: node.params.duration / TICKS_PER_SECOND,
				}
			: null,
	};
}

/** Longest side of the sheet a text in space is written on. */
const MAX_SHEET = 4096;

/** Sharp enough for how large the text gets on the frame, with room for shadows and flying letters. */
function sheetFor({
	measuredText,
	middle,
	flight,
}: {
	measuredText: ResolvedTextNodeState["measuredText"];
	middle: { x: number; y: number };
	flight: Flight;
}): TextSheet {
	const room = measuredText.scaledFontSize * 1.5;
	const width = measuredText.visualRect.width + room * 2;
	const height = measuredText.visualRect.height + room * 2;
	const slope = slopeAt(flight.flight[flight.flight.length >> 1], 0, 0);
	const seen = slope ? Math.max(Math.hypot(slope[0], slope[2]), Math.hypot(slope[1], slope[3])) : 1;
	// In steps, so a text that grows is not written anew for every frame.
	const wanted = 2 ** (Math.ceil(Math.log2(Math.max(0.05, seen)) * 3) / 3);
	const scale = Math.min(wanted, MAX_SHEET / width, MAX_SHEET / height);
	return {
		width: Math.max(2, Math.ceil(width * scale)),
		height: Math.max(2, Math.ceil(height * scale)),
		scale,
		middle,
	};
}

async function resolveBlurBackgroundNode({
	node,
	context,
}: {
	node: BlurBackgroundNode;
	context: ResolveContext;
}): Promise<ResolvedBlurBackgroundNodeState | null> {
	const clipTime = context.time - node.params.timeOffset;
	if (clipTime < 0 || clipTime >= node.params.duration) {
		return null;
	}

	const whole = await resolveBackdropSource({ node, clipTime });
	if (!whole) {
		return null;
	}
	const backdropSource = isCropped(node.params.crop) ? cutBackdrop(whole, node.params.crop, node) : whole;

	return {
		backdropSource,
		passes: buildGaussianBlurPasses({
			sigmaX: intensityToSigma({
				intensity: node.params.blurIntensity,
				resolution: context.renderer.width,
				reference: 1920,
			}),
			sigmaY: intensityToSigma({
				intensity: node.params.blurIntensity,
				resolution: context.renderer.height,
				reference: 1080,
			}),
		}),
	};
}

function cutBackdrop(whole: BackdropSource, crop: ClipCrop, owner: object): BackdropSource {
	return { source: applyCrop({ owner, ...whole, crop, frameKey: 0 }), ...croppedSize(whole, crop) };
}

async function resolveBackdropSource({
	node,
	clipTime,
}: {
	node: BlurBackgroundNode;
	clipTime: number;
}): Promise<BackdropSource | null> {
	if (node.params.mediaType === "video") {
		const sourceTimeTicks =
			node.params.trimStart +
			getSourceTimeAtClipTime({
				clipTime,
				retime: node.params.retime,
			});
		const frame = await videoCache.getFrameAt({
			mediaId: node.params.mediaId,
			file: node.params.file,
			time: mediaTimeToSeconds({ time: roundMediaTime({ time: sourceTimeTicks }) }),
			streamKey: node.params.streamKey,
			maxSize: node.params.maxDecodeSize,
		});
		if (!frame) {
			return null;
		}

		return {
			source: frame.canvas,
			width: frame.canvas.width,
			height: frame.canvas.height,
		};
	}

	const source = await loadImageSource({ url: node.params.url, maxSourceSize: node.params.maxDecodeSize }).catch(() => null);
	return source && {
		source: source.source,
		width: source.width,
		height: source.height,
	};
}

function movedParams({ effectParams, animations }: EffectLayerNode["params"], localTime: number) {
	if (!animations) return effectParams;
	return Object.fromEntries(
		Object.entries(effectParams).map(([key, fallbackValue]) => [
			key,
			resolveAnimationPathValueAtTime({ animations, propertyPath: key, localTime: Math.max(0, localTime), fallbackValue }),
		]),
	);
}

function resolveEffectLayerNode({
	node,
	context,
}: {
	node: EffectLayerNode;
	context: ResolveContext;
}): ResolvedEffectLayerNodeState | null {
	const time = context.time;
	if (
		time < node.params.timeOffset - 1e-6 ||
		time >= node.params.timeOffset + node.params.duration + 1e-6
	) {
		return null;
	}

	const definition = effectsRegistry.get(node.params.effectType);
	const passes = resolveEffectPasses({
		definition,
		effectParams: movedParams(node.params, time - node.params.timeOffset),
		width: context.renderer.width,
		height: context.renderer.height,
	});
	if (passes.length === 0) {
		return null;
	}

	return {
		passes,
	};
}

/** Moves and slightly zooms a frame to cancel camera shake. */
function stabilizeTransform({
	transform,
	data,
	sourceSeconds,
	source,
	contain,
}: {
	transform: Transform;
	data: StabilizeData;
	sourceSeconds: number;
	/** The whole picture; the shake is measured in it. */
	source: { width: number; height: number };
	/** Pixels of the frame for each of the picture's. */
	contain: number;
}): Transform {
	if (data.times.length === 0) return transform;
	const zoom = data.zoom || 1;
	const scaleX = transform.scaleX * zoom;
	const scaleY = transform.scaleY * zoom;
	const dx = sampleAt(data.times, data.dx, sourceSeconds) * source.width * contain * scaleX;
	const dy = sampleAt(data.times, data.dy, sourceSeconds) * source.height * contain * scaleY;
	return {
		...transform,
		scaleX,
		scaleY,
		position: { x: transform.position.x + dx, y: transform.position.y + dy },
	};
}

/** The crop, then rounded corners, border and shadow; keeps the picture's size when the frame grows. */
function withClipStyle({
	node,
	context,
	frameKey,
	state: whole,
}: {
	node: VideoNode | ImageNode;
	context: ResolveContext;
	frameKey: string | number;
	/** With the whole picture as its source. */
	state: ResolvedVisualSourceNodeState;
}): ResolvedVisualSourceNodeState {
	const size = { width: whole.sourceWidth, height: whole.sourceHeight };
	const left = croppedSize(size, node.params.crop);
	const state = {
		...whole,
		source: applyCrop({ owner: node, source: whole.source, ...size, crop: node.params.crop, frameKey }),
		sourceWidth: left.width,
		sourceHeight: left.height,
	};
	const style = styleAt(node.params.clipStyle, node.params.animations, state.localTime);
	if (!style) return state;
	const styled = applyClipStyle({
		owner: node,
		source: state.source,
		width: state.sourceWidth,
		height: state.sourceHeight,
		style,
		frameKey,
	});
	if (styled.source === state.source) return state;
	const fix = paddedScaleFix(
		{ width: context.renderer.width, height: context.renderer.height },
		{ width: state.sourceWidth, height: state.sourceHeight },
		styled.pad,
	);
	return {
		...state,
		source: styled.source,
		sourceWidth: styled.width,
		sourceHeight: styled.height,
		plane: planeOf(styled, context.renderer, fix),
		transform: { ...state.transform, scaleX: state.transform.scaleX * fix, scaleY: state.transform.scaleY * fix },
	};
}

/** A picture's size once it fits the frame, before its own transform. */
function planeOf(size: { width: number; height: number }, frame: { width: number; height: number }, scale = 1) {
	const contain = Math.min(frame.width / size.width, frame.height / size.height) * scale;
	return { width: size.width * contain, height: size.height * contain };
}

const animatedSurfaces = new ChipMap<object, { canvases: OffscreenCanvas[]; index: number; lastKey: string }>();

/** Draws the moving background for this frame into one of two canvases. */
function resolveAnimatedBackgroundNode({
	node,
	context,
}: {
	node: AnimatedBackgroundNode;
	context: ResolveContext;
}): ResolvedBlurBackgroundNodeState | null {
	const preset = getAnimatedBackground(node.preset);
	if (!preset || typeof OffscreenCanvas === "undefined") return null;
	// Drawn at reduced size; it is soft, and the compositor scales it up.
	const scale = Math.min(1, 960 / Math.max(context.renderer.width, context.renderer.height));
	const width = Math.max(2, Math.round(context.renderer.width * scale));
	const height = Math.max(2, Math.round(context.renderer.height * scale));
	let surface = animatedSurfaces.get(node);
	if (!surface) {
		surface = { canvases: [new OffscreenCanvas(width, height), new OffscreenCanvas(width, height)], index: 0, lastKey: "" };
		animatedSurfaces.set(node, surface);
	}
	const seconds = context.time / TICKS_PER_SECOND;
	const key = `${node.preset}:${Math.round(seconds * 60)}:${width}x${height}`;
	if (key !== surface.lastKey) {
		surface.index = (surface.index + 1) % 2;
		const canvas = surface.canvases[surface.index];
		if (canvas.width !== width || canvas.height !== height) {
			canvas.width = width;
			canvas.height = height;
		}
		const ctx = canvas.getContext("2d");
		if (!ctx) return null;
		ctx.clearRect(0, 0, width, height);
		preset.draw(ctx, width, height, seconds);
		surface.lastKey = key;
	}
	const canvas = surface.canvases[surface.index];
	return { backdropSource: { source: canvas, width, height }, passes: [] };
}
