// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { drawStaged } from "@/stage/engine";
import { isSeenFromBehind, onScreen, placementOf } from "@/stage/matrix";
import { isTurned, withFrame } from "@/transitions/apply";
import type { TransitionFrame } from "@/transitions/definitions";

const scratch: HTMLCanvasElement[] = [];

/** A cleared canvas of this size, reused from call to call. */
function scratchContext(index: number, width: number, height: number): CanvasRenderingContext2D | null {
	scratch[index] ??= document.createElement("canvas");
	const canvas = scratch[index];
	if (canvas.width !== width || canvas.height !== height) {
		canvas.width = width;
		canvas.height = height;
	}
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.globalCompositeOperation = "source-over";
	ctx.globalAlpha = 1;
	ctx.filter = "none";
	ctx.clearRect(0, 0, width, height);
	return ctx;
}

/**
 * One picture, filling the frame, moved the way a transition or an animation
 * moves it at this moment. `cut` may take more away from it (see-through
 * letters) before it is laid over what is already there.
 */
export function drawLayer({
	ctx,
	picture,
	frame,
	width,
	height,
	cut,
}: {
	ctx: CanvasRenderingContext2D;
	picture: CanvasImageSource;
	frame: TransitionFrame;
	width: number;
	height: number;
	cut?: (layer: CanvasRenderingContext2D) => void;
}): void {
	const opacity = Math.min(1, Math.max(0, frame.opacity ?? 1));
	if (opacity <= 0.001) return;
	const layer = scratchContext(0, width, height);
	if (!layer) return;

	const scale = frame.scale ?? 1;
	const blur = Math.max(frame.blurX ?? 0, frame.blurY ?? 0) * (Math.max(width, height) / 1920) * 2;
	layer.save();
	if (blur > 0.2) layer.filter = `blur(${blur.toFixed(1)}px)`;
	if (isTurned(frame)) {
		drawTurned({ ctx: layer, picture, frame, width, height });
		layer.restore();
		finish();
		return;
	}
	layer.translate(width / 2 + (frame.dx ?? 0) * width, height / 2 + (frame.dy ?? 0) * height);
	layer.rotate(((frame.rotate ?? 0) * Math.PI) / 180);
	layer.scale(scale * (frame.scaleX ?? 1), scale * (frame.scaleY ?? 1));
	layer.drawImage(picture, -width / 2, -height / 2, width, height);
	if (frame.overlay && frame.overlay.opacity > 0) {
		layer.filter = "none";
		layer.globalAlpha = Math.min(1, frame.overlay.opacity);
		layer.fillStyle = frame.overlay.color;
		layer.fillRect(-width / 2, -height / 2, width, height);
	}
	layer.restore();
	finish();

	/** Takes away what the frame hides, and lays it over the rest. */
	function finish() {
		if (!layer) return;
		if (frame.mask) {
			const mask = scratchContext(1, width, height);
			if (mask) {
				frame.mask.draw(mask, width, height);
				layer.globalCompositeOperation = "destination-in";
				layer.drawImage(mask.canvas, 0, 0);
				layer.globalCompositeOperation = "source-over";
			}
		}
		cut?.(layer);
		ctx.globalAlpha = opacity;
		ctx.drawImage(layer.canvas, 0, 0);
		ctx.globalAlpha = 1;
	}
}

/** A picture of this size in the middle of the frame, turned in space the way the renderer turns it. */
export function drawTurned({
	ctx,
	picture,
	frame,
	width,
	height,
	size = { width, height },
}: {
	ctx: CanvasRenderingContext2D;
	picture: CanvasImageSource;
	frame: TransitionFrame;
	width: number;
	height: number;
	size?: { width: number; height: number };
}): void {
	const plain = { scaleX: 1, scaleY: 1, rotate: 0, position: { x: 0, y: 0 } };
	const placement = placementOf(withFrame({ transform: plain, frame, width, height }));
	const h = onScreen({ placement, frame: { width, height } });
	if (frame.oneSided && isSeenFromBehind(h, false)) return;
	drawStaged(ctx, { width, height }, { source: picture, plane: size, flight: [h], looks: 1 });
}
