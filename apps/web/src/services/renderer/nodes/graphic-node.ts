import { createCanvasSurface } from "../canvas-utils";
import {
	DEFAULT_GRAPHIC_SOURCE_SIZE,
	GRAPHIC_RENDER_SCALE,
	getGraphicDefinition,
	registerDefaultGraphics,
} from "@/graphics";
import type { ParamValues } from "@/params";
import {
	VisualNode,
	type ResolvedVisualNodeState,
	type VisualNodeParams,
} from "./visual-node";

export interface GraphicNodeParams extends VisualNodeParams {
	definitionId: string;
	params: ParamValues;
	/** Preview only: show self-drawing graphics finished on a paused first frame. */
	previewHoldStart?: boolean;
}

export interface ResolvedGraphicNodeState extends ResolvedVisualNodeState {
	resolvedParams: ParamValues;
	/** The clip's width divided by its height, before transitions and animations move it. */
	aspect?: number;
}

/** Thinner lines than this have no corners to keep round. */
const MAX_ASPECT = 16;
/** Longest side of a drawing, in pixels. */
const MAX_SIDE = 2048;

/** The size to draw a graphic at: a square, or the clip's own shape when it keeps its proportions. */
export function graphicSize(aspect: number): { width: number; height: number; scale: number } {
	const isTall = aspect < 1;
	const ratio = isTall ? 1 / aspect : aspect;
	const short = DEFAULT_GRAPHIC_SOURCE_SIZE;
	// In steps, so a shape that grows bit by bit isn't drawn again for each pixel.
	const long = Number.isFinite(ratio) ? Math.min(MAX_ASPECT * short, Math.round((short * ratio) / 16) * 16) : short;
	return {
		width: isTall ? short : long,
		height: isTall ? long : short,
		scale: Math.min(GRAPHIC_RENDER_SCALE, MAX_SIDE / long),
	};
}

export class GraphicNode extends VisualNode<
	GraphicNodeParams,
	ResolvedGraphicNodeState
> {
	private cachedKey: string | null = null;
	private cachedSource: OffscreenCanvas | null = null;
	private surfaces: Array<{ canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D } | undefined> = [];
	private flip = 0;

	constructor(params: GraphicNodeParams) {
		super(params);
		registerDefaultGraphics();
	}

	getSource({
		resolvedParams,
		aspect = 1,
	}: Pick<ResolvedGraphicNodeState, "resolvedParams" | "aspect">): OffscreenCanvas {
		const definition = getGraphicDefinition({
			definitionId: this.params.definitionId,
		});
		const { width, height, scale } = graphicSize(definition.keepsProportions ? aspect : 1);
		const cacheKey = JSON.stringify({
			definitionId: this.params.definitionId,
			params: resolvedParams,
			width,
			height,
		});
		if (this.cachedSource && this.cachedKey === cacheKey) {
			return this.cachedSource;
		}

		// Two surfaces taken in turn: animated graphics redraw every frame, and the
		// compositor re-uploads a texture only when its source object changes.
		this.flip = 1 - this.flip;
		const pixels = { width: Math.round(width * scale), height: Math.round(height * scale) };
		let surface = this.surfaces[this.flip];
		if (surface?.canvas.width !== pixels.width || surface.canvas.height !== pixels.height) {
			surface = this.surfaces[this.flip] = createCanvasSurface(pixels);
		}
		const { canvas, context } = surface;
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.clearRect(0, 0, pixels.width, pixels.height);
		context.save();
		context.setTransform(scale, 0, 0, scale, 0, 0);
		try {
			definition.render({
				ctx: context,
				params: resolvedParams,
				width,
				height,
			});
		} catch (error) {
			console.warn(`[graphics] ${this.params.definitionId} failed to draw:`, error);
		} finally {
			context.restore();
		}

		this.cachedKey = cacheKey;
		this.cachedSource = canvas;
		return canvas;
	}
}
