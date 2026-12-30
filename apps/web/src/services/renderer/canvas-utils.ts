export function createCanvasSurface({
	width,
	height,
}: {
	width: number;
	height: number;
}): {
	canvas: OffscreenCanvas;
	context: OffscreenCanvasRenderingContext2D;
} {
	// A clip that is just growing out of nothing is less than a pixel wide, and a
	// canvas without a size can't be drawn.
	const canvas = new OffscreenCanvas(Math.max(1, width || 1), Math.max(1, height || 1));
	const context = canvas.getContext("2d");
	if (!context) {
		throw new Error("Failed to create 2D rendering context");
	}
	return { canvas, context };
}
