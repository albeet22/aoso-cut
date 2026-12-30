import { compositorUses, noteCompositorUse } from "./compositor/usage";
import { getAndroid } from "@/android/bridge";
import type { FrameRate } from "opencut-wasm";
import type { AnyBaseNode } from "./nodes/base-node";
import { limitLooks } from "@/stage/engine";
import { isPhoneLayout } from "@/utils/phone";
import { createCanvasSurface } from "./canvas-utils";
import { buildFrameDescriptor } from "./compositor/frame-descriptor";
import { wasmCompositor } from "./compositor/wasm-compositor";
import { resolveRenderTree } from "./resolve";
import { holdProxies } from "@/media/proxy";
import { videoCache } from "@/services/video-cache/service";
import {
	measureSpanAsync,
	measureSpanSync,
	onRenderPerfFrameComplete,
} from "@/diagnostics/render-perf";

export type CanvasRendererParams = {
	width: number;
	height: number;
	fps: FrameRate;
};

/**
 * Every renderer draws through one shared compositor, whose canvas is also
 * the preview on screen. This counts renders so the preview can tell when
 * something else (a thumbnail, scopes, a still export) drew over it.
 */
/** Exports in progress (they render through the compositor many times a second). */
let runningExports = 0;

export function beginCompositorExport(): () => void {
	runningExports++;
	if (runningExports === 1) {
		videoCache.beginExport();
		holdProxies(true);
	}
	// On a phone the screen stays on while an export runs.
	if (runningExports === 1) void getAndroid()?.keepAwake({ on: true }).catch(() => {});
	let ended = false;
	return () => {
		if (ended) return;
		ended = true;
		runningExports = Math.max(0, runningExports - 1);
		if (runningExports === 0) {
			videoCache.endExport();
			holdProxies(false);
		}
		if (runningExports === 0) void getAndroid()?.keepAwake({ on: false }).catch(() => {});
	};
}

export function isCompositorExporting(): boolean {
	return runningExports > 0;
}

type CopyTarget = {
	canvas: HTMLCanvasElement | OffscreenCanvas;
	context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
};

export class CanvasRenderer {
	/** The compositor use count right after this renderer's last frame. */
	private lastCompositorRender = -1;

	/** True when the shared compositor still shows this renderer's last frame. */
	ownsCompositorFrame(): boolean {
		return this.lastCompositorRender === compositorUses();
	}

	canvas: OffscreenCanvas;
	context: OffscreenCanvasRenderingContext2D;
	width: number;
	height: number;
	fps: FrameRate;

	constructor({ width, height, fps }: CanvasRendererParams) {
		this.width = width;
		this.height = height;
		this.fps = fps;

		const surface = createCanvasSurface({ width, height });
		this.canvas = surface.canvas;
		this.context = surface.context;
	}

	getOutputCanvas(): HTMLCanvasElement {
		wasmCompositor.ensureInitialized({
			width: this.width,
			height: this.height,
		});
		return wasmCompositor.getCanvas();
	}

	setSize({ width, height }: { width: number; height: number }) {
		this.width = width;
		this.height = height;

		const surface = createCanvasSurface({ width, height });
		this.canvas = surface.canvas;
		this.context = surface.context;
	}

	/**
	 * Draws a frame. With `copyTo`, the result is copied out in the same
	 * step, before any other renderer can draw over the shared compositor.
	 */
	async render({ node, time, copyTo }: { node: AnyBaseNode; time: number; copyTo?: CopyTarget }) {
		videoCache.nextPicture();
		await measureSpanAsync({
			name: "resolve",
			fn: () => resolveRenderTree({ node, renderer: this, time }),
		});
		const { frame, textures } = await measureSpanAsync({
			name: "buildFrame",
			fn: () => buildFrameDescriptor({ node, renderer: this }),
		});
		wasmCompositor.ensureInitialized({
			width: this.width,
			height: this.height,
		});
		limitLooks(isCompositorExporting() ? (isPhoneLayout() ? 32 : null) : isPhoneLayout() ? 14 : 24);
		measureSpanSync({
			name: "syncTextures",
			fn: () => wasmCompositor.syncTextures(textures),
		});
		measureSpanSync({
			name: "renderFrame",
			fn: () => wasmCompositor.render(frame),
		});
		this.lastCompositorRender = noteCompositorUse();
		if (copyTo) {
			copyTo.context.drawImage(wasmCompositor.getCanvas(), 0, 0, copyTo.canvas.width, copyTo.canvas.height);
		}
	}

	async renderToCanvas({
		node,
		time,
		targetCanvas,
	}: {
		node: AnyBaseNode;
		time: number;
		targetCanvas: HTMLCanvasElement;
	}) {
		const ctx = targetCanvas.getContext("2d");
		if (!ctx) {
			throw new Error("Failed to get target canvas context");
		}
		await measureSpanAsync({
			name: "drawImage",
			fn: () => this.render({ node, time, copyTo: { canvas: targetCanvas, context: ctx } }),
		});
		onRenderPerfFrameComplete();
	}
}
