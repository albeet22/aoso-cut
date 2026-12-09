// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Curved text: the text is drawn straight into a scratch canvas (so Arabic
 * letters stay joined and every style still applies), then bent by drawing
 * thin vertical strips along an arc or a wave.
 */

export type CurveStyle = "arc" | "wave";

export interface TextCurve {
	/** -1..1. Arc: + bends up like a rainbow, - like a smile, ±1 a full circle. Wave: height. */
	amount: number;
	style: CurveStyle;
}

export function readTextCurve(params: Record<string, unknown>): TextCurve | null {
	const raw = params["curve.amount"];
	const amount = typeof raw === "number" && Number.isFinite(raw) ? raw / 100 : 0;
	if (Math.abs(amount) < 0.01) return null;
	const style = params["curve.style"] === "wave" ? "wave" : "arc";
	return { amount: Math.max(-1, Math.min(1, amount)), style };
}

/**
 * Where a point `x` along the straight text (centre = 0) lands, and the
 * angle of the text there. `width` is the text's straight length.
 */
export function curvePoint(curve: TextCurve, x: number, width: number, height: number): { x: number; y: number; angle: number } {
	if (curve.style === "wave") {
		const amplitude = curve.amount * height * 0.6;
		const k = (2 * Math.PI * 1.5) / Math.max(1, width);
		return {
			x,
			y: -amplitude * Math.sin(k * x),
			angle: Math.atan(-amplitude * k * Math.cos(k * x)),
		};
	}
	const sweep = Math.abs(curve.amount) * 2 * Math.PI * 0.97;
	const radius = width / sweep;
	const phi = x / radius;
	// Centred vertically: lift by half the drop at the ends.
	const drop = radius * (1 - Math.cos(sweep / 2));
	if (curve.amount > 0) {
		return { x: radius * Math.sin(phi), y: radius * (1 - Math.cos(phi)) - drop / 2, angle: phi };
	}
	return { x: radius * Math.sin(phi), y: -radius * (1 - Math.cos(phi)) + drop / 2, angle: -phi };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Draws `draw` (which paints text around the origin inside `box`) bent along
 * the curve. `box` is the text's rectangle relative to the origin.
 */
export function drawCurved({
	ctx,
	curve,
	box,
	pad,
	draw,
}: {
	ctx: Ctx;
	curve: TextCurve;
	box: { left: number; top: number; width: number; height: number };
	pad: number;
	draw: (scratch: OffscreenCanvasRenderingContext2D) => void;
}): void {
	const m = ctx.getTransform();
	const scale = Math.min(4, Math.max(0.25, Math.hypot(m.a, m.b)));
	const left = box.left - pad;
	const top = box.top - pad;
	const width = box.width + pad * 2;
	const height = box.height + pad * 2;
	const pw = Math.max(1, Math.ceil(width * scale));
	const ph = Math.max(1, Math.ceil(height * scale));
	if (pw * ph > 40_000_000) return;
	const scratch = new OffscreenCanvas(pw, ph);
	const sctx = scratch.getContext("2d");
	if (!sctx) return;
	sctx.scale(scale, scale);
	sctx.translate(-left, -top);
	draw(sctx);

	// Strips about 2 device pixels wide, slightly overlapped to hide seams.
	const strips = Math.max(8, Math.min(1500, Math.round(pw / 2)));
	const stripWidth = width / strips;
	const centre = left + width / 2;
	for (let i = 0; i < strips; i++) {
		const sx = i * stripWidth;
		const x = left + sx + stripWidth / 2 - centre;
		const p = curvePoint(curve, x, box.width, box.height);
		ctx.save();
		ctx.translate(centre + p.x, p.y);
		ctx.rotate(p.angle);
		ctx.drawImage(
			scratch,
			Math.floor(sx * scale),
			0,
			Math.ceil(stripWidth * scale) + 1,
			ph,
			-stripWidth / 2,
			top,
			stripWidth + 1 / scale,
			height,
		);
		ctx.restore();
	}
}
