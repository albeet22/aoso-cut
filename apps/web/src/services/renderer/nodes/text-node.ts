import { BaseNode } from "./base-node";
import type { TextElement } from "@/timeline";
import type { EffectPass } from "@/effects/types";
import type { BlendMode, Transform } from "@/rendering";
import { drawMeasuredTextLayout } from "@/text/primitives";
import { drawCurved, readTextCurve } from "@/text/curve";
import type { MeasuredTextElement } from "@/text/measure-element";
import type { RevealFrame } from "@/text/reveal";
import type { LetterFrame } from "@/text/letters";

export type TextNodeParams = TextElement & {
	transform: Transform;
	opacity: number;
	blendMode?: BlendMode;
	canvasCenter: { x: number; y: number };
	canvasHeight: number;
	textBaseline?: CanvasTextBaseline;
};

export interface ResolvedTextNodeState {
	transform: Transform;
	opacity: number;
	textColor: string;
	backgroundColor: string;
	effectPasses: EffectPass[][];
	measuredText: MeasuredTextElement;
	/** Animated caption state for this frame. */
	reveal?: RevealFrame | null;
	/** Letter-by-letter animation for this frame. */
	letters?: LetterFrame | null;
}

export class TextNode extends BaseNode<TextNodeParams, ResolvedTextNodeState> {}

export function renderTextToContext({
	node,
	ctx,
}: {
	node: TextNode;
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}): void {
	const resolved = node.resolved;
	if (!resolved) {
		return;
	}

	const x = resolved.transform.position.x + node.params.canvasCenter.x;
	const y = resolved.transform.position.y + node.params.canvasCenter.y;
	const baseline = node.params.textBaseline ?? "middle";

	ctx.save();
	ctx.translate(x, y);
	ctx.scale(resolved.transform.scaleX, resolved.transform.scaleY);
	if (resolved.transform.rotate) {
		ctx.rotate((resolved.transform.rotate * Math.PI) / 180);
	}

	const paint = (target: typeof ctx | OffscreenCanvasRenderingContext2D) =>
		drawMeasuredTextLayout({
			ctx: target,
			layout: resolved.measuredText,
			textColor: resolved.textColor,
			background: resolved.measuredText.resolvedBackground,
			backgroundColor: resolved.backgroundColor,
			textBaseline: baseline,
			reveal: resolved.reveal,
			letters: resolved.letters,
			...readTextOutlineAndShadow({
				params: node.params.params,
				fontSize: resolved.measuredText.scaledFontSize,
			}),
		});
	const curve = readTextCurve(node.params.params);
	if (curve) {
		const layout = resolved.measuredText;
		const width = layout.block.maxWidth;
		const left = layout.textAlign === "left" ? 0 : layout.textAlign === "right" ? -width : -width / 2;
		drawCurved({
			ctx,
			curve,
			box: { left, top: -layout.block.height / 2, width, height: layout.block.height },
			pad: layout.scaledFontSize * 0.9,
			draw: paint,
		});
	} else {
		paint(ctx);
	}

	ctx.restore();
}

function num(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function str(value: unknown, fallback: string): string {
	return typeof value === "string" && value.length > 0 ? value : fallback;
}

/**
 * Outline and shadow sizes are stored as a percentage of the font size, so a
 * style keeps its look when the text is resized.
 */
export function readTextOutlineAndShadow({
	params,
	fontSize,
}: {
	params: Record<string, unknown>;
	fontSize: number;
}): {
	outline: { width: number; color: string } | null;
	shadow: { color: string; blur: number; offsetX: number; offsetY: number } | null;
	gradient: { color: string; angle: number } | null;
	glow: { color: string; size: number } | null;
	extrude: { depth: number; color: string } | null;
} {
	const unit = fontSize / 100;
	const outlineWidth = num(params["stroke.width"], 0);
	const shadowOn = params["shadow.enabled"] === true;
	return {
		outline:
			outlineWidth > 0
				? { width: outlineWidth * unit, color: str(params["stroke.color"], "#000000") }
				: null,
		shadow: shadowOn
			? {
					color: str(params["shadow.color"], "#000000"),
					blur: num(params["shadow.blur"], 20) * unit,
					offsetX: num(params["shadow.offsetX"], 6) * unit,
					offsetY: num(params["shadow.offsetY"], 6) * unit,
				}
			: null,
		gradient:
			params["gradient.enabled"] === true
				? { color: str(params["gradient.color"], "#ff4fd8"), angle: num(params["gradient.angle"], 90) }
				: null,
		glow:
			params["glow.enabled"] === true
				? { color: str(params["glow.color"], "#00e5ff"), size: num(params["glow.size"], 25) * unit }
				: null,
		extrude:
			num(params["extrude.depth"], 0) > 0
				? { depth: num(params["extrude.depth"], 0) * unit, color: str(params["extrude.color"], "#7a1fa2") }
				: null,
	};
}
