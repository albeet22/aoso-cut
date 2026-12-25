// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Pictures of a project without its background. The compositor always paints
 * over something solid, so each frame is drawn over black and over white:
 * where the two differ, the background shows through by that much.
 */
import type { CanvasRenderer } from "./canvas-renderer";
import { ColorNode } from "./nodes/color-node";
import type { RootNode } from "./nodes/root-node";

/** The background a scene has to be built with for this. */
export const SEE_THROUGH_BACKGROUND = { type: "color", color: "#000000" } as const;

/** Works out the see-through picture from the two solid ones; writes it over `onBlack`. */
export function takeBackgroundOut(onBlack: Uint8ClampedArray, onWhite: Uint8ClampedArray): void {
	for (let i = 0; i < onBlack.length; i += 4) {
		const through = (onWhite[i] - onBlack[i] + (onWhite[i + 1] - onBlack[i + 1]) + (onWhite[i + 2] - onBlack[i + 2])) / 3;
		const alpha = Math.round(255 - Math.max(0, through));
		if (alpha <= 0) {
			onBlack[i] = onBlack[i + 1] = onBlack[i + 2] = onBlack[i + 3] = 0;
			continue;
		}
		// On black a colour is as dark as it is see-through.
		if (alpha < 255) {
			const back = 255 / alpha;
			onBlack[i] = onBlack[i] * back;
			onBlack[i + 1] = onBlack[i + 1] * back;
			onBlack[i + 2] = onBlack[i + 2] * back;
		}
		onBlack[i + 3] = alpha;
	}
}

type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Draws frames without their background into canvases of one size. */
export class SeeThroughRenderer {
	private readonly scratch: OffscreenCanvasRenderingContext2D;

	constructor(
		private readonly renderer: CanvasRenderer,
		private readonly node: RootNode,
		private readonly size: { width: number; height: number },
	) {
		const context = new OffscreenCanvas(size.width, size.height).getContext("2d", { willReadFrequently: true });
		if (!context) throw new Error("Could not create the export canvas");
		context.imageSmoothingQuality = "high";
		this.scratch = context;
	}

	private async drawOver(color: string, time: number): Promise<ImageData> {
		const [background] = this.node.children;
		if (!(background instanceof ColorNode)) throw new Error("The scene has no background to take out");
		background.params = { color };
		const { width, height } = this.size;
		await this.renderer.render({ node: this.node, time, copyTo: { canvas: this.scratch.canvas, context: this.scratch } });
		return this.scratch.getImageData(0, 0, width, height);
	}

	async render({ time, target }: { time: number; target: Context }): Promise<void> {
		const onBlack = await this.drawOver("#000000", time);
		const onWhite = await this.drawOver("#ffffff", time);
		takeBackgroundOut(onBlack.data, onWhite.data);
		target.putImageData(onBlack, 0, 0);
	}
}
