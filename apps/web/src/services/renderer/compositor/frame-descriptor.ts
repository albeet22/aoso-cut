import { drawCssBackground } from "@/gradients";
import { useFontsVersion } from "@/fonts/fonts-version";
import { DEFAULT_GRAPHIC_SOURCE_SIZE } from "@/graphics";
import { getMaskDefinition } from "@/masks";
import { incrementCounter } from "@/diagnostics/render-perf";
import type { AnyBaseNode } from "../nodes/base-node";
import { ChipMap } from "../chip";
import type { CanvasRenderer } from "../canvas-renderer";
import { createCanvasSurface } from "../canvas-utils";
import { BlurBackgroundNode } from "../nodes/blur-background-node";
import { ColorNode } from "../nodes/color-node";
import { EffectLayerNode } from "../nodes/effect-layer-node";
import {
	GraphicNode,
	type ResolvedGraphicNodeState,
} from "../nodes/graphic-node";
import { ImageNode } from "../nodes/image-node";
import { RootNode } from "../nodes/root-node";
import { StickerNode } from "../nodes/sticker-node";
import { renderTextToContext, TextNode } from "../nodes/text-node";
import { VideoNode } from "../nodes/video-node";
import type { ResolvedVisualSourceNodeState } from "../nodes/visual-node";
import type {
	FrameDescriptor,
	FrameItemDescriptor,
	LayerMaskDescriptor,
	QuadTransformDescriptor,
	TextureCanvasDrawFn,
	TextureUploadDescriptor,
} from "./types";
import type { TransitionFrame } from "@/transitions/definitions";
import { drawBehind } from "@/transitions/gaps";
import { TICKS_PER_SECOND } from "@/wasm";
import { applyClipFx } from "@/fx/engine";
import { drawStaged, type Edges } from "@/stage/engine";
import type { FrameSize } from "@/stage/matrix";
import type { Flight } from "@/stage/place";

export async function buildFrameDescriptor({
	node,
	renderer,
}: {
	node: AnyBaseNode;
	renderer: CanvasRenderer;
}): Promise<{
	frame: FrameDescriptor;
	textures: TextureUploadDescriptor[];
}> {
	const items: FrameItemDescriptor[] = [];
	const textures = new Map<string, TextureUploadDescriptor>();

	await collectNode({
		node,
		renderer,
		path: "root",
		items,
		textures,
	});

	incrementCounter({ name: "frameItems", by: items.length });
	incrementCounter({ name: "frameTextures", by: textures.size });

	return {
		frame: {
			width: renderer.width,
			height: renderer.height,
			clear: {
				color: [0, 0, 0, 1],
			},
			items,
		},
		textures: [...textures.values()],
	};
}

async function collectNode({
	node,
	renderer,
	path,
	items,
	textures,
}: {
	node: AnyBaseNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}): Promise<void> {
	if (node.onlyCuts) return;
	if (node instanceof RootNode) {
		for (let index = 0; index < node.children.length; index++) {
			await collectNode({
				node: node.children[index],
				renderer,
				path: `${path}:${index}`,
				items,
				textures,
			});
		}
		return;
	}

	if (node instanceof ColorNode) {
		const textureId = `${path}:color`;
		const { width, height } = renderer;
		textures.set(textureId, {
			kind: "rendered",
			id: textureId,
			contentHash: `color:${node.params.color}:${width}x${height}`,
			width,
			height,
			draw: (ctx) => {
				if (/gradient\(/i.test(node.params.color)) {
					drawCssBackground({ ctx, width, height, css: node.params.color });
				} else {
					ctx.fillStyle = node.params.color;
					ctx.fillRect(0, 0, width, height);
				}
			},
		});
		items.push({
			type: "layer",
			textureId,
			transform: fullCanvasTransform(renderer),
			opacity: 1,
			blendMode: "normal",
			effectPassGroups: [],
			mask: null,
		});
		return;
	}

	if (node instanceof EffectLayerNode) {
		if (!node.resolved || node.resolved.passes.length === 0) {
			return;
		}
		items.push({
			type: "sceneEffect",
			effect_pass_groups: [node.resolved.passes],
		});
		return;
	}

	if (node instanceof BlurBackgroundNode) {
		if (!node.resolved) {
			return;
		}
		const textureId = `${path}:blur-background`;
		const { width, height } = renderer;
		const { backdropSource, passes } = node.resolved;
		// Backdrop pixels come from a decoded video/image frame whose identity
		// already changes when it changes. Hashing the source reference is
		// enough to let us skip redraws on frozen frames.
		const contentHash = `blur:${identityKey(backdropSource.source)}:${backdropSource.width}x${backdropSource.height}:${width}x${height}`;
		textures.set(textureId, {
			kind: "rendered",
			id: textureId,
			contentHash,
			width,
			height,
			draw: (ctx) => {
				const coverScale = Math.max(
					width / backdropSource.width,
					height / backdropSource.height,
				);
				const scaledWidth = backdropSource.width * coverScale;
				const scaledHeight = backdropSource.height * coverScale;
				const offsetX = (width - scaledWidth) / 2;
				const offsetY = (height - scaledHeight) / 2;
				ctx.drawImage(
					backdropSource.source,
					offsetX,
					offsetY,
					scaledWidth,
					scaledHeight,
				);
			},
		});
		items.push({
			type: "layer",
			textureId,
			transform: fullCanvasTransform(renderer),
			opacity: 1,
			blendMode: "normal",
			// Animated backgrounds have no blur passes.
			effectPassGroups: passes.length > 0 ? [passes] : [],
			mask: null,
		});
		return;
	}

	if (
		node instanceof VideoNode ||
		node instanceof ImageNode ||
		node instanceof StickerNode ||
		node instanceof GraphicNode
	) {
		await collectVisualSourceNode({
			node,
			renderer,
			path,
			items,
			textures,
		});
		return;
	}

	if (node instanceof TextNode) {
		collectTextNode({
			node,
			renderer,
			path,
			items,
			textures,
		});
	}
}

async function collectVisualSourceNode({
	node,
	renderer,
	path,
	items,
	textures,
}: {
	node: VideoNode | ImageNode | StickerNode | GraphicNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}) {
	if (!node.resolved) {
		return;
	}

	const source =
		node instanceof GraphicNode
			? node.getSource(node.resolved)
			: node.resolved.source;
	if (!source) {
		return;
	}

	// A graphic is placed as the square it is made in, however it is drawn.
	const sourceWidth =
		node instanceof GraphicNode
			? DEFAULT_GRAPHIC_SOURCE_SIZE
			: (node.resolved as ResolvedVisualSourceNodeState).sourceWidth;
	const sourceHeight =
		node instanceof GraphicNode
			? DEFAULT_GRAPHIC_SOURCE_SIZE
			: (node.resolved as ResolvedVisualSourceNodeState).sourceHeight;
	const texture =
		node instanceof GraphicNode
			? { width: (source as OffscreenCanvas).width, height: (source as OffscreenCanvas).height }
			: { width: sourceWidth, height: sourceHeight };
	const place = placeOf({ renderer, resolved: node.resolved, sourceWidth, sourceHeight });
	const { edges } = node.resolved;
	const { transform, flight } = place;

	const textureId = `${path}:source`;
	textures.set(
		textureId,
		flight
			? placedTexture({ id: textureId, renderer, source, place, edges })
			: { kind: "external", id: textureId, source, ...texture },
	);

	if (node.resolved.behind) {
		pushBehindLayer({
			source,
			sourceWidth: texture.width,
			sourceHeight: texture.height,
			opacity: node.resolved.behind,
			localTime: node.resolved.localTime,
			renderer,
			path,
			items,
			textures,
		});
		if (node.resolved.opacity <= 0.001) return;
	}

	const { mask, strokeLayer } = buildMaskArtifacts({
		node,
		renderer,
		path,
		place,
		textures,
	});

	const transitionFrame = node.resolved.transition ?? null;
	const shownMask = transitionFrame?.mask
		? cutMask({
				elementMask: mask,
				shape: transitionFrame.mask,
				id: `${path}:transition-mask`,
				renderer,
				textures,
			})
		: mask;
	const layerMask = matteMask({ node, elementMask: shownMask, path, renderer, textures });
	const onFrame = flight ? fullCanvasTransform(renderer) : transform;

	items.push({
		type: "layer",
		textureId,
		transform: onFrame,
		opacity: node.resolved.opacity,
		blendMode: node.params.blendMode ?? "normal",
		effectPassGroups: node.resolved.effectPasses,
		mask: layerMask,
	});

	const overlay = transitionFrame?.overlay;
	if (
		overlay &&
		overlay.opacity > 0.001 &&
		(node instanceof VideoNode || node instanceof ImageNode)
	) {
		const overlayTextureId = `${path}:transition-overlay`;
		const paint = (ctx: Parameters<TextureCanvasDrawFn>[0]) => {
			ctx.fillStyle = overlay.color;
			ctx.fillRect(0, 0, 4, 4);
		};
		textures.set(
			overlayTextureId,
			flight
				? {
						kind: "rendered",
						id: overlayTextureId,
						contentHash: `overlay:${overlay.color}:${place.key}`,
						width: renderer.width,
						height: renderer.height,
						draw: (ctx) => {
							const { canvas, context } = createCanvasSurface({ width: 4, height: 4 });
							paint(context);
							drawPlaced({ ctx, renderer, source: canvas, place });
						},
					}
				: {
						kind: "rendered",
						id: overlayTextureId,
						contentHash: `overlay:${overlay.color}`,
						width: 4,
						height: 4,
						draw: paint,
					},
		);
		items.push({
			type: "layer",
			textureId: overlayTextureId,
			transform: onFrame,
			opacity: Math.min(1, overlay.opacity) * node.resolved.opacity,
			blendMode: "normal",
			effectPassGroups: [],
			mask: layerMask,
		});
	}

	if (strokeLayer) {
		items.push(strokeLayer);
	}
}

/** Longest side of the soft copy behind a transition: it is only seen blurred. */
const BEHIND_SIZE = 72;
/** The copy follows a playing video this many times a second. */
const BEHIND_FPS = 10;

/** A soft copy of the clip over the whole frame, under a transition that would show black. */
function pushBehindLayer({
	source,
	sourceWidth,
	sourceHeight,
	opacity,
	localTime,
	renderer,
	path,
	items,
	textures,
}: {
	source: CanvasImageSource;
	sourceWidth: number;
	sourceHeight: number;
	opacity: number;
	localTime: number;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}) {
	const shrink = BEHIND_SIZE / Math.max(renderer.width, renderer.height);
	const width = Math.max(8, Math.round(renderer.width * shrink));
	const height = Math.max(8, Math.round(renderer.height * shrink));
	const textureId = `${path}:behind`;
	textures.set(textureId, {
		kind: "rendered",
		id: textureId,
		contentHash: `behind:${identityKey(source)}:${Math.floor((localTime * BEHIND_FPS) / TICKS_PER_SECOND)}:${width}x${height}`,
		width,
		height,
		draw: (ctx) => drawBehind(ctx, { source, width: sourceWidth, height: sourceHeight }, width, height),
	});
	items.push({
		type: "layer",
		textureId,
		transform: fullCanvasTransform(renderer),
		opacity,
		blendMode: "normal",
		effectPassGroups: [],
		mask: null,
	});
}

/** What another layer cuts out of this one, on top of its own mask. */
function matteMask({
	node,
	elementMask,
	path,
	renderer,
	textures,
}: {
	node: AnyBaseNode;
	elementMask: LayerMaskDescriptor | null;
	path: string;
	renderer: CanvasRenderer;
	textures: Map<string, TextureUploadDescriptor>;
}): LayerMaskDescriptor | null {
	const matte = node.cutsWith;
	if (!matte) return elementMask;
	const { width, height } = renderer;
	const shown = matte.nodes.find((piece) => piece.resolved);
	const picture = shown ? pictureOf(shown, renderer) : null;
	return cutMask({
		elementMask,
		shape: {
			key: `${matte.by}:${matte.inverted}:${picture?.key ?? "nothing"}`,
			draw: (ctx) => {
				if (matte.inverted) {
					ctx.fillStyle = "#fff";
					ctx.fillRect(0, 0, width, height);
				}
				if (!picture) return;
				const { canvas, context } = createCanvasSurface({ width, height });
				picture.draw(context);
				ctx.save();
				if (matte.inverted) ctx.globalCompositeOperation = "destination-out";
				if (matte.by === "light") {
					const { canvas: bright, context: brightCtx } = createCanvasSurface({ width, height });
					const flat = [1, 0, width / 2, 0, 1, height / 2, 0, 0, 1];
					drawStaged(brightCtx, renderer, { source: canvas, plane: { width, height }, flight: [flat], looks: 1, light: true });
					ctx.drawImage(bright, 0, 0);
				} else {
					ctx.drawImage(canvas, 0, 0);
				}
				ctx.restore();
			},
		},
		id: `${path}:matte`,
		renderer,
		textures,
	});
}

/** A layer as it looks on the whole frame, for another one to be cut with. */
function pictureOf(node: AnyBaseNode, renderer: CanvasRenderer): { key: string; draw: TextureCanvasDrawFn } | null {
	if (!node.resolved) return null;
	if (node instanceof TextNode && node.resolved) {
		const { opacity } = node.resolved;
		return {
			key: textKey(node, renderer),
			draw: (ctx) => {
				ctx.globalAlpha = opacity;
				drawText({ ctx, node, renderer });
			},
		};
	}
	if (
		node instanceof VideoNode ||
		node instanceof ImageNode ||
		node instanceof StickerNode ||
		node instanceof GraphicNode
	) {
		if (!node.resolved) return null;
		const source = node instanceof GraphicNode ? node.getSource(node.resolved) : node.resolved.source;
		if (!source) return null;
		const { opacity } = node.resolved;
		const place = placeOf({
			renderer,
			resolved: node.resolved,
			sourceWidth: node instanceof GraphicNode ? DEFAULT_GRAPHIC_SOURCE_SIZE : (node.resolved as ResolvedVisualSourceNodeState).sourceWidth,
			sourceHeight: node instanceof GraphicNode ? DEFAULT_GRAPHIC_SOURCE_SIZE : (node.resolved as ResolvedVisualSourceNodeState).sourceHeight,
		});
		return {
			key: `${identityKey(source)}:${place.key}:${opacity}`,
			draw: (ctx) => {
				ctx.globalAlpha = opacity;
				drawPlaced({ ctx, renderer, source, place });
			},
		};
	}
	return null;
}

/** Cuts a clip's own mask (if any) further, to a shape drawn over the whole frame. */
function cutMask({
	elementMask,
	shape,
	id,
	renderer,
	textures,
}: {
	elementMask: LayerMaskDescriptor | null;
	shape: NonNullable<TransitionFrame["mask"]>;
	id: string;
	renderer: CanvasRenderer;
	textures: Map<string, TextureUploadDescriptor>;
}): LayerMaskDescriptor {
	const { width, height } = renderer;
	const elementTexture = elementMask ? textures.get(elementMask.textureId) : undefined;
	const elementDraw =
		elementTexture && elementTexture.kind === "rendered" ? elementTexture.draw : null;
	const elementHash =
		elementTexture && elementTexture.kind === "rendered" ? elementTexture.contentHash : "none";
	const inverted = elementMask?.inverted ?? false;

	textures.set(id, {
		kind: "rendered",
		id,
		contentHash: `cut:${shape.key}:${elementHash}:${inverted}:${width}x${height}`,
		width,
		height,
		draw: (ctx) => {
			const { canvas: shapeCanvas, context: shapeCtx } = createCanvasSurface({
				width,
				height,
			});
			shape.draw(shapeCtx, width, height);

			if (!elementDraw) {
				ctx.drawImage(shapeCanvas, 0, 0);
				return;
			}

			const { canvas: clipCanvas, context: clipCtx } = createCanvasSurface({
				width,
				height,
			});
			elementDraw(clipCtx);
			ctx.save();
			if (inverted) {
				// Bake the inversion in, since the result is no longer inverted as a whole.
				ctx.fillStyle = "#fff";
				ctx.fillRect(0, 0, width, height);
				ctx.globalCompositeOperation = "destination-out";
				ctx.drawImage(clipCanvas, 0, 0);
			} else {
				ctx.drawImage(clipCanvas, 0, 0);
			}
			ctx.globalCompositeOperation = "destination-in";
			ctx.drawImage(shapeCanvas, 0, 0);
			ctx.restore();
		},
	});

	return {
		textureId: id,
		feather: elementMask?.feather ?? 0,
		inverted: false,
	};
}

/** Everything a text's look depends on: plain data, far cheaper to write out than to draw again. */
function textKey(node: TextNode, renderer: CanvasRenderer): string {
	return `text:${renderer.width}x${renderer.height}:${JSON.stringify({
		params: node.params,
		resolved: node.resolved,
		fonts: useFontsVersion.getState().version,
	})}`;
}

const textSheets = new ChipMap<TextNode, { key: string; canvas: OffscreenCanvas }>();

/** The text on a sheet of its own, written again only when it changes. */
function sheetOf(node: TextNode): OffscreenCanvas | null {
	const { resolved } = node;
	if (!resolved?.sheet) return null;
	// How it is placed changes with every frame of a movement, and does not matter here.
	const { flight: _flight, transform: _transform, opacity: _opacity, effectPasses: _passes, seconds: _seconds, fx: _fx, ...looks } = resolved;
	const key = JSON.stringify({ params: node.params, looks, fonts: useFontsVersion.getState().version });
	const last = textSheets.get(node);
	if (last?.key === key) return last.canvas;
	const { width, height } = resolved.sheet;
	const { canvas, context } = createCanvasSurface({ width, height });
	renderTextToContext({ node, ctx: context });
	textSheets.set(node, { key, canvas });
	return canvas;
}

function drawText({
	ctx,
	node,
	renderer,
}: {
	ctx: Parameters<TextureCanvasDrawFn>[0];
	node: TextNode;
	renderer: CanvasRenderer;
}) {
	const { resolved } = node;
	const { flight, sheet, fx } = resolved ?? {};
	const canvas = flight && sheet ? sheetOf(node) : null;
	if (!flight || !sheet || !canvas) {
		renderTextToContext({ node, ctx });
		return;
	}
	const { width, height } = sheet;
	const source = applyClipFx({ owner: node, source: canvas, width, height, fx, time: resolved?.seconds ?? 0, frameKey: 0 });
	drawStaged(ctx, renderer, { source, plane: { width: width / sheet.scale, height: height / sheet.scale }, ...flight });
}

function collectTextNode({
	node,
	renderer,
	path,
	items,
	textures,
}: {
	node: TextNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}) {
	if (!node.resolved) {
		return;
	}

	const textureId = `${path}:text`;
	const { width, height } = renderer;
	textures.set(textureId, {
		kind: "rendered",
		id: textureId,
		contentHash: textKey(node, renderer),
		width,
		height,
		draw: (ctx) => drawText({ ctx, node, renderer }),
	});
	items.push({
		type: "layer",
		textureId,
		transform: fullCanvasTransform(renderer),
		opacity: node.resolved.opacity,
		blendMode: node.params.blendMode ?? "normal",
		effectPassGroups: node.resolved.effectPasses,
		mask: matteMask({ node, elementMask: null, path, renderer, textures }),
	});
}

/** Where a layer's picture goes: a flat box, or a flight through space. */
interface LayerPlace {
	/** The flat box; of a layer in space only its size counts. */
	transform: QuadTransformDescriptor;
	flight?: Flight;
	plane: FrameSize;
	/** Tells one place from another. */
	key: string;
}

function placeOf({
	renderer,
	resolved,
	sourceWidth,
	sourceHeight,
}: Parameters<typeof computeVisualTransform>[0]): LayerPlace {
	const transform = computeVisualTransform({ renderer, resolved, sourceWidth, sourceHeight });
	const { flight, plane } = resolved;
	return {
		transform,
		flight,
		plane: plane ?? { width: transform.width, height: transform.height },
		key: flight ? JSON.stringify([transform.width, transform.height, plane, flight]) : transformHash(transform),
	};
}

function drawPlaced({
	ctx,
	renderer,
	source,
	place,
	edges,
}: {
	ctx: Parameters<TextureCanvasDrawFn>[0];
	renderer: CanvasRenderer;
	source: CanvasImageSource;
	place: LayerPlace;
	edges?: Edges;
}) {
	if (place.flight) drawStaged(ctx, renderer, { source, plane: place.plane, edges, ...place.flight });
	else drawTransformedCanvas({ ctx, source, transform: place.transform });
}

function placedTexture({
	id,
	renderer,
	source,
	place,
	edges,
}: {
	id: string;
	renderer: CanvasRenderer;
	source: CanvasImageSource;
	place: LayerPlace;
	edges?: Edges;
}): TextureUploadDescriptor {
	const { width, height } = renderer;
	return {
		kind: "rendered",
		id,
		contentHash: `placed:${identityKey(source)}:${place.key}:${edges}:${width}x${height}`,
		width,
		height,
		draw: (ctx) => drawPlaced({ ctx, renderer, source, place, edges }),
	};
}

function computeVisualTransform({
	renderer,
	resolved,
	sourceWidth,
	sourceHeight,
}: {
	renderer: CanvasRenderer;
	resolved: ResolvedVisualSourceNodeState | ResolvedGraphicNodeState;
	sourceWidth: number;
	sourceHeight: number;
}): QuadTransformDescriptor {
	const containScale = Math.min(
		renderer.width / sourceWidth,
		renderer.height / sourceHeight,
	);
	const scaledWidth = sourceWidth * containScale * resolved.transform.scaleX;
	const scaledHeight = sourceHeight * containScale * resolved.transform.scaleY;
	const absWidth = Math.abs(scaledWidth);
	const absHeight = Math.abs(scaledHeight);

	return {
		centerX: renderer.width / 2 + resolved.transform.position.x,
		centerY: renderer.height / 2 + resolved.transform.position.y,
		width: absWidth,
		height: absHeight,
		rotationDegrees: resolved.transform.rotate,
		flipX: scaledWidth < 0,
		flipY: scaledHeight < 0,
	};
}

function fullCanvasTransform(
	renderer: CanvasRenderer,
): QuadTransformDescriptor {
	return {
		centerX: renderer.width / 2,
		centerY: renderer.height / 2,
		width: renderer.width,
		height: renderer.height,
		rotationDegrees: 0,
		flipX: false,
		flipY: false,
	};
}

function buildMaskArtifacts({
	node,
	renderer,
	path,
	place,
	textures,
}: {
	node: VideoNode | ImageNode | StickerNode | GraphicNode;
	renderer: CanvasRenderer;
	path: string;
	place: LayerPlace;
	textures: Map<string, TextureUploadDescriptor>;
}): {
	mask: LayerMaskDescriptor | null;
	strokeLayer: FrameItemDescriptor | null;
} {
	const { transform } = place;
	const mask = (node.resolved?.masks ?? node.params.masks)?.[0];
	if (!mask) {
		return { mask: null, strokeLayer: null };
	}

	const definition = getMaskDefinition(mask.type);

	if (definition.isActive?.(mask.params) === false) {
		return { mask: null, strokeLayer: null };
	}

	const { body } = definition.renderer;
	const usesOpaqueFastPath =
		body.kind === "drawWithFeather" &&
		mask.params.feather === 0 &&
		Boolean(body.opaqueFastPath);
	// drawWithFeather renderers encode feathering analytically in their canvas output
	// (e.g. split mask uses a linear gradient instead of JFA). The descriptor feather is
	// zeroed so the GPU compositor copies the mask texture as-is and does not run a second
	// JFA feather pass on top of an already-soft texture.
	const feather = body.kind === "drawWithFeather" ? 0 : mask.params.feather;

	const maskTextureId = `${path}:mask`;
	const { width: canvasWidth, height: canvasHeight } = renderer;
	const maskContentHash = `mask:${mask.type}:${JSON.stringify(mask.params)}:${place.key}:${canvasWidth}x${canvasHeight}:body=${body.kind}:fastPath=${usesOpaqueFastPath}`;
	const drawMask: TextureCanvasDrawFn = (ctx) => {
		const { canvas: elementMaskCanvas, context: elementMaskCtx } =
			createCanvasSurface({
				width: Math.round(transform.width),
				height: Math.round(transform.height),
			});

		switch (body.kind) {
			case "fillPath": {
				const path2d = body.buildPath({
					resolvedParams: mask.params,
					width: transform.width,
					height: transform.height,
				});
				elementMaskCtx.fillStyle = "white";
				elementMaskCtx.fill(path2d);
				break;
			}
			case "drawOpaque":
				body.drawOpaque({
					resolvedParams: mask.params,
					ctx: elementMaskCtx,
					width: Math.round(transform.width),
					height: Math.round(transform.height),
				});
				break;
			case "drawWithFeather":
				if (usesOpaqueFastPath && body.opaqueFastPath) {
					const path2d = body.opaqueFastPath.buildPath({
						resolvedParams: mask.params,
						width: transform.width,
						height: transform.height,
					});
					elementMaskCtx.fillStyle = "white";
					elementMaskCtx.fill(path2d);
				} else {
					body.drawWithFeather({
						resolvedParams: mask.params,
						ctx: elementMaskCtx,
						width: Math.round(transform.width),
						height: Math.round(transform.height),
						feather: mask.params.feather,
					});
				}
				break;
		}

		drawPlaced({ ctx, renderer, source: elementMaskCanvas, place });
	};
	textures.set(maskTextureId, {
		kind: "rendered",
		id: maskTextureId,
		contentHash: maskContentHash,
		width: canvasWidth,
		height: canvasHeight,
		draw: drawMask,
	});

	const stroke = definition.renderer.stroke;
	const hasStroke = mask.params.strokeWidth > 0 && Boolean(stroke);
	let strokeLayer: FrameItemDescriptor | null = null;
	if (hasStroke && stroke) {
		const strokeTextureId = `${path}:mask-stroke`;
		const strokeContentHash = `stroke:${mask.type}:${JSON.stringify(mask.params)}:${place.key}:${canvasWidth}x${canvasHeight}:stroke=${stroke.kind}`;
		const drawStroke: TextureCanvasDrawFn = (ctx) => {
			const { canvas: strokeCanvas, context: strokeCtx } = createCanvasSurface({
				width: Math.round(transform.width),
				height: Math.round(transform.height),
			});

			switch (stroke.kind) {
				case "renderStroke":
					stroke.renderStroke({
						resolvedParams: mask.params,
						ctx: strokeCtx,
						width: transform.width,
						height: transform.height,
					});
					break;
				case "strokeFromPath": {
					const strokePath = stroke.buildStrokePath({
						resolvedParams: mask.params,
						width: transform.width,
						height: transform.height,
					});
					strokeCtx.strokeStyle = mask.params.strokeColor;
					strokeCtx.lineWidth = mask.params.strokeWidth;
					strokeCtx.stroke(strokePath);
					break;
				}
			}

			drawPlaced({ ctx, renderer, source: strokeCanvas, place });
		};
		textures.set(strokeTextureId, {
			kind: "rendered",
			id: strokeTextureId,
			contentHash: strokeContentHash,
			width: canvasWidth,
			height: canvasHeight,
			draw: drawStroke,
		});
		strokeLayer = {
			type: "layer",
			textureId: strokeTextureId,
			transform: fullCanvasTransform(renderer),
			opacity: 1,
			blendMode: "normal",
			effectPassGroups: [],
			mask: null,
		};
	}

	return {
		mask: {
			textureId: maskTextureId,
			feather,
			inverted: mask.params.inverted,
		},
		strokeLayer,
	};
}

function drawTransformedCanvas({
	ctx,
	source,
	transform,
}: {
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	source: CanvasImageSource;
	transform: QuadTransformDescriptor;
}) {
	const x = transform.centerX - transform.width / 2;
	const y = transform.centerY - transform.height / 2;
	const flipX = transform.flipX ? -1 : 1;
	const flipY = transform.flipY ? -1 : 1;
	const requiresTransform =
		transform.rotationDegrees !== 0 || flipX !== 1 || flipY !== 1;

	ctx.save();
	if (requiresTransform) {
		ctx.translate(transform.centerX, transform.centerY);
		ctx.rotate((transform.rotationDegrees * Math.PI) / 180);
		ctx.scale(flipX, flipY);
		ctx.translate(-transform.centerX, -transform.centerY);
	}
	ctx.drawImage(source, x, y, transform.width, transform.height);
	ctx.restore();
}

function transformHash(transform: QuadTransformDescriptor): string {
	return `${transform.centerX}:${transform.centerY}:${transform.width}:${transform.height}:${transform.rotationDegrees}:${transform.flipX ? 1 : 0}:${transform.flipY ? 1 : 0}`;
}

// Stable identity key for CanvasImageSource. Using a WeakMap → counter keeps
// hash string length bounded and avoids holding sources alive.
const identityKeys = new WeakMap<object, number>();
let nextIdentity = 1;
function identityKey(source: CanvasImageSource): string {
	if (typeof source === "object" && source !== null) {
		let key = identityKeys.get(source);
		if (key === undefined) {
			key = nextIdentity++;
			identityKeys.set(source, key);
		}
		return `@${key}`;
	}
	return "@?";
}
