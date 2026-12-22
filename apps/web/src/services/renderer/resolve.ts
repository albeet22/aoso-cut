import { measureSpanAsync } from "@/diagnostics/render-perf";
import { placeFollowingRegions } from "@/tracking/privacy";
import { mediaTimeToSeconds, roundMediaTime, TICKS_PER_SECOND } from "@/wasm";
import { getElementLocalTime } from "@/animation";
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
import type { TransitionFrame } from "@/transitions/definitions";
import { fillsFrame } from "@/transitions/gaps";
import { applyColorFilter } from "@/filters/apply";
import { resolveMotionFrame } from "@/motion/runtime";
import { revealFrame } from "@/text/reveal";
import { applyClipFx } from "@/fx/engine";
import { applyGrade } from "@/grade/apply";
import { applyClipStyle } from "@/clip-style/apply";
import { getAnimatedBackground } from "@/background/animated/presets";
import { paddedScaleFix } from "@/clip-style/style";
import { sampleAt } from "@/tracking/core";
import type { StabilizeData } from "@/tracking/types";
import { combineFx } from "@/fx/layers";
import type { CanvasRenderer } from "./canvas-renderer";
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
import { TextNode, type ResolvedTextNodeState } from "./nodes/text-node";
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

	await Promise.all(
		node.children.map((child) => resolveNode({ node: child, context })),
	);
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
}: {
	params: VisualNodeParams;
	context: ResolveContext;
	sourceWidth: number;
	sourceHeight: number;
}): ResolvedVisualNodeState | null {
	const state = resolveClipTransition({
		time: context.time,
		timeOffset: params.timeOffset,
		duration: params.duration,
		sides: params.transitions,
	});
	if (!state) {
		return null;
	}
	const motionFrame = resolveMotionFrame({
		motion: params.motion,
		clipTime: state.clipTime,
		duration: params.duration,
	});
	const frame =
		state.frame && motionFrame
			? mergeFrames(state.frame, motionFrame)
			: (state.frame ?? motionFrame);
	const isGone = frame !== null && (frame.opacity ?? 1) <= 0.001;
	if (isGone && state.behind === 0) {
		return null;
	}

	const localTime = getElementLocalTime({
		timelineTime: params.timeOffset + state.clipTime,
		elementStartTime: params.timeOffset,
		elementDuration: params.duration,
	});
	const baseTransform = resolveTransformAtTime({
		baseTransform: params.transform,
		animations: params.animations,
		localTime,
	});
	const transform = applyTransitionTransform({
		transform: baseTransform,
		frame,
		width: context.renderer.width,
		height: context.renderer.height,
	});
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
		opacity,
		effectPasses,
		transition: frame,
		behind: fills ? state.behind : 0,
	};
}

function applyTransitionTransform({
	transform,
	frame,
	width,
	height,
}: {
	transform: ResolvedVisualNodeState["transform"];
	frame: TransitionFrame | null;
	width: number;
	height: number;
}): ResolvedVisualNodeState["transform"] {
	if (!frame) {
		return transform;
	}
	const scale = frame.scale ?? 1;
	return {
		...transform,
		position: {
			x: transform.position.x + (frame.dx ?? 0) * width,
			y: transform.position.y + (frame.dy ?? 0) * height,
		},
		scaleX: transform.scaleX * scale * (frame.scaleX ?? 1),
		scaleY: transform.scaleY * scale * (frame.scaleY ?? 1),
		rotate: transform.rotate + (frame.rotate ?? 0),
	};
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

	const resolvedState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: frame.canvas.width,
		sourceHeight: frame.canvas.height,
	});
	if (!resolvedState) {
		return null;
	}
	const visualState = node.params.stabilize
		? stabilizeTransform({
				state: resolvedState,
				data: node.params.stabilize,
				sourceSeconds: sourceTimeTicks / TICKS_PER_SECOND,
				sourceWidth: frame.canvas.width,
				sourceHeight: frame.canvas.height,
				canvasWidth: context.renderer.width,
				canvasHeight: context.renderer.height,
			})
		: resolvedState;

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
					css: node.params.colorFilterCss ?? "",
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
				clipFx: placeFollowingRegions(node.params.videoFx, node.params.tracking, sourceSeconds),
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
	});
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: source.width,
		sourceHeight: source.height,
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
					css: node.params.colorFilterCss ?? "",
					frameKey: 0,
				}),
				width: source.width,
				height: source.height,
				grade: node.params.grade,
				frameKey: 0,
			}),
			width: source.width,
			height: source.height,
			fx: combineFx({ clipFx: node.params.videoFx, layers: node.params.fxLayers, time: context.time }),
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
	const source = await loadStickerSource({ stickerId: node.params.stickerId });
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
			fx: combineFx({ clipFx: node.params.videoFx, layers: node.params.fxLayers, time: context.time }),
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

	return {
		transform: applyTransitionTransform({
			transform: resolveTransformAtTime({
				baseTransform: node.params.transform,
				animations: node.params.animations,
				localTime,
			}),
			frame: motionFrame,
			width: context.renderer.width,
			height: context.renderer.height,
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
		measuredText: measureTextElement({
			element: node.params,
			canvasWidth: node.params.canvasCenter.x * 2,
			canvasHeight: node.params.canvasHeight,
			localTime,
			ctx: getTextMeasurementContext(),
		}),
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

	const backdropSource = await resolveBackdropSource({ node, clipTime });
	if (!backdropSource) {
		return null;
	}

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

	const source = await loadImageSource({ url: node.params.url });
	return {
		source: source.source,
		width: source.width,
		height: source.height,
	};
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
		effectParams: node.params.effectParams,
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
function stabilizeTransform<T extends { transform: ResolvedVisualNodeState["transform"] }>({
	state,
	data,
	sourceSeconds,
	sourceWidth,
	sourceHeight,
	canvasWidth,
	canvasHeight,
}: {
	state: T;
	data: StabilizeData;
	sourceSeconds: number;
	sourceWidth: number;
	sourceHeight: number;
	canvasWidth: number;
	canvasHeight: number;
}): T {
	if (data.times.length === 0) return state;
	const contain = Math.min(canvasWidth / sourceWidth, canvasHeight / sourceHeight);
	const zoom = data.zoom || 1;
	const scaleX = state.transform.scaleX * zoom;
	const scaleY = state.transform.scaleY * zoom;
	const width = sourceWidth * contain * scaleX;
	const height = sourceHeight * contain * scaleY;
	const dx = sampleAt(data.times, data.dx, sourceSeconds) * width;
	const dy = sampleAt(data.times, data.dy, sourceSeconds) * height;
	return {
		...state,
		transform: {
			...state.transform,
			scaleX,
			scaleY,
			position: { x: state.transform.position.x + dx, y: state.transform.position.y + dy },
		},
	};
}

/** Rounded corners, border and shadow; keeps the picture's size when the frame grows. */
function withClipStyle({
	node,
	context,
	frameKey,
	state,
}: {
	node: VideoNode | ImageNode;
	context: ResolveContext;
	frameKey: string | number;
	state: ResolvedVisualSourceNodeState;
}): ResolvedVisualSourceNodeState {
	const style = node.params.clipStyle;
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
		transform: { ...state.transform, scaleX: state.transform.scaleX * fix, scaleY: state.transform.scaleY * fix },
	};
}

const animatedSurfaces = new WeakMap<object, { canvases: OffscreenCanvas[]; index: number; lastKey: string }>();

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
