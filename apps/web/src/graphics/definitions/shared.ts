import type { ParamDefinition } from "@/params";

export type GraphicStrokeAlign = "inside" | "center" | "outside";

export const STROKE_ALIGN_PARAM: ParamDefinition<"strokeAlign"> = {
	key: "strokeAlign",
	label: "Side",
	type: "select",
	default: "center",
	group: "stroke",
	options: [
		{ value: "inside", label: "Inside" },
		{ value: "center", label: "Center" },
		{ value: "outside", label: "Outside" },
	],
};

/** Room the border needs inside the drawing's edges, so none of it is cut off. */
export function strokeInset(align: GraphicStrokeAlign, strokeWidth: number): number {
	if (align === "outside") return strokeWidth;
	return align === "center" ? strokeWidth / 2 : 0;
}
