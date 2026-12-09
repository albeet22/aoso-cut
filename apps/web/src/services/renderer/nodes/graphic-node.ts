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
	}: {
		resolvedParams: ParamValues;
	}): OffscreenCanvas {
		const definition = getGraphicDefinition({
			definitionId: this.params.definitionId,
		});
		const cacheKey = JSON.stringify({
			definitionId: this.params.definitionId,
			params: resolvedParams,
		});
		if (this.cachedSource && this.cachedKey === cacheKey) {
			return this.cachedSource;
		}

		// Two surfaces taken in turn: animated graphics redraw every frame, and the
		// compositor re-uploads a texture only when its source object changes.
		const size = DEFAULT_GRAPHIC_SOURCE_SIZE * GRAPHIC_RENDER_SCALE;
		this.flip = 1 - this.flip;
		const { canvas, context } =
			this.surfaces[this.flip] ?? (this.surfaces[this.flip] = createCanvasSurface({ width: size, height: size }));
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.clearRect(0, 0, size, size);
		context.save();
		context.setTransform(GRAPHIC_RENDER_SCALE, 0, 0, GRAPHIC_RENDER_SCALE, 0, 0);
		try {
			definition.render({
				ctx: context,
				params: resolvedParams,
				width: DEFAULT_GRAPHIC_SOURCE_SIZE,
				height: DEFAULT_GRAPHIC_SOURCE_SIZE,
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
