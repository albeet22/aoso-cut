import type { ParamDefinition, ParamValues } from "@/params";

export const DEFAULT_GRAPHIC_SOURCE_SIZE = 512;
/** Graphics are drawn at this multiple of the logical size, so they stay sharp when shown big. */
export const GRAPHIC_RENDER_SCALE = 2;
/** Param key carrying the clip time (seconds) for animated graphics. */
export const GRAPHIC_TIME_PARAM = "__t";

export interface GraphicRenderContext {
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	params: ParamValues;
	width: number;
	height: number;
}

export interface GraphicDefinition {
	id: string;
	name: string;
	keywords: string[];
	params: ParamDefinition[];
	/**
	 * Drawn again on every frame: the renderer passes the clip's own time in
	 * seconds as `params.__t` (absent in thumbnails, which show the end state).
	 */
	animated?: boolean;
	/** Hidden from the shapes library (e.g. freehand drawings, which need the draw tool). */
	hidden?: boolean;
	/** Size when added from the library (1 = as tall as the canvas). */
	defaultScale?: number;
	/** Library section; plain shapes when absent. */
	section?: "annotations";
	render(context: GraphicRenderContext): void;
}

export interface GraphicInstance {
	definitionId: string;
	params: ParamValues;
}
