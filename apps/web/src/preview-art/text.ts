// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { readTextOutlineAndShadow } from "@/services/renderer/nodes/text-node";
import { getTextMeasurementContext, measureTextElement } from "@/text/measure-element";
import { drawMeasuredTextLayout } from "@/text/primitives";
import type { TextElement } from "@/timeline";

type Canvas = { width: number; height: number };

/**
 * A text clip on a card, drawn by the renderer's own code: laid out for the
 * whole `canvas`, then shrunk to the card. (x, y) is its middle on the canvas.
 */
export function drawText({
	ctx,
	params,
	canvas,
	x,
	y,
	scale,
}: {
	ctx: CanvasRenderingContext2D;
	params: TextElement["params"];
	canvas: Canvas;
	x: number;
	y: number;
	/** Card pixels per canvas pixel. */
	scale: number;
}): void {
	const layout = measureTextElement({
		element: { params, animations: undefined },
		canvasWidth: canvas.width,
		canvasHeight: canvas.height,
		localTime: 0,
		ctx: getTextMeasurementContext(),
	});
	const look = readTextOutlineAndShadow({ params, fontSize: layout.scaledFontSize });
	ctx.save();
	ctx.scale(scale, scale);
	ctx.translate(x, y);
	drawMeasuredTextLayout({
		ctx,
		layout,
		textColor: String(params.color ?? "#ffffff"),
		background: layout.resolvedBackground,
		backgroundColor: String(params["background.color"] ?? "transparent"),
		...look,
		// Canvas shadows don't shrink with the drawing.
		shadow: look.shadow && {
			...look.shadow,
			blur: look.shadow.blur * scale,
			offsetX: look.shadow.offsetX * scale,
			offsetY: look.shadow.offsetY * scale,
		},
		glow: look.glow && { ...look.glow, size: look.glow.size * scale },
	});
	ctx.restore();
}
