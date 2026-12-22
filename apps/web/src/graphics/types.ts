import type { ParamDefinition, ParamValues } from "@/params";

export const DEFAULT_GRAPHIC_SOURCE_SIZE = 512;
/** Graphics are drawn at this multiple of the logical size, so they stay sharp when shown big. */
export const GRAPHIC_RENDER_SCALE = 2;
/** Param key carrying the clip time (seconds) for animated graphics. */
export const GRAPHIC_TIME_PARAM = "__t";
/** Seconds on the whole timeline (for graphics that follow the project's sound). */
export const GRAPHIC_TIMELINE_TIME_PARAM = "__T";
/** The clip's length in seconds (for progress bars and timers). */
export const GRAPHIC_DURATION_PARAM = "__d";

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
	/**
	 * Drawn at the clip's real width and height instead of being stretched from
	 * a square: corners stay round and the border the same all around.
	 */
	keepsProportions?: boolean;
	/** Hidden from the shapes library (e.g. freehand drawings, which need the draw tool). */
	hidden?: boolean;
	/** Moves with the project's sound (needs the audio analysis). */
	audioReactive?: boolean;
	/** Size when added from the library (1 = as tall as the canvas). */
	defaultScale?: number;
	/** Canvas-aware transform when added from the library (overrides defaultScale). */
	placeOnCanvas?: (canvas: { width: number; height: number }) => Record<string, number>;
	/** Added from the library, it covers the whole project (progress bars, timers). */
	spanProject?: boolean;
	/** Library section; plain shapes when absent. */
	section?: "annotations" | "audio";
	render(context: GraphicRenderContext): void;
}

export interface GraphicInstance {
	definitionId: string;
	params: ParamValues;
}
