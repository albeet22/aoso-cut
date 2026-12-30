import {
	abandonGpu,
	getCompositorCanvas,
	getLastFrameProfile,
	initCompositor,
	initializeGpu,
	releaseTexture,
	renderFrame,
	resizeCompositor,
	uploadTexture,
} from "opencut-wasm";
import {
	incrementCounter,
	isRenderPerfEnabled,
	recordWasmFrameProfile,
} from "@/diagnostics/render-perf";
import { forgetPictures } from "../chip";
import { noteCompositorUse } from "./usage";
import type {
	ExternalTextureDescriptor,
	FrameDescriptor,
	RenderedTextureDescriptor,
	TextureUploadDescriptor,
} from "./types";

/**
 * One slot in the derived-texture cache. The OffscreenCanvas is persistent —
 * we reuse and redraw into it across frames, which is the change that takes
 * the WebGL upload path off the per-frame critical path for static content.
 */
type RenderedCacheEntry = {
	kind: "rendered";
	canvas: OffscreenCanvas;
	contentHash: string;
	width: number;
	height: number;
};

type ExternalCacheEntry = {
	kind: "external";
	source: CanvasImageSource;
	width: number;
	height: number;
};

/** How long to wait before each try for a new chip. A browser can keep a page from it for two minutes. */
const PAUSES_MS = [100, 400, 1000, 2000, 4000, 8000, 15_000, 20_000, 30_000, 30_000, 30_000];

export class ChipLost extends Error {
	constructor() {
		super("The graphics chip was taken away");
	}
}

class WasmCompositor {
	private canvas: HTMLCanvasElement | null = null;
	private gl: WebGL2RenderingContext | null = null;
	private initializedSize: { width: number; height: number } | null = null;
	private cache = new Map<string, RenderedCacheEntry | ExternalCacheEntry>();
	private lost = false;
	private lostListeners = new Set<() => void>();
	private canvasListeners = new Set<() => void>();
	private reviving: Promise<boolean> | null = null;

	ensureInitialized({ width, height }: { width: number; height: number }) {
		if (this.isLost()) throw new ChipLost();
		if (!this.canvas) {
			initCompositor(width, height);
			const canvas = getCompositorCanvas();
			this.canvas = canvas;
			// The one the drawing module made; null when it draws with WebGPU.
			this.gl = canvas.getContext("webgl2");
			canvas.addEventListener("webglcontextlost", () => {
				if (this.canvas === canvas) this.markLost();
			});
			this.initializedSize = { width, height };
			return;
		}

		// The GPU effect helpers may resize the shared canvas (WebGL fallback),
		// so check the canvas itself, not only what we last asked for.
		if (
			!this.initializedSize ||
			this.initializedSize.width !== width ||
			this.initializedSize.height !== height ||
			this.canvas.width !== width ||
			this.canvas.height !== height
		) {
			resizeCompositor(width, height);
			this.initializedSize = { width, height };
		}
	}

	/**
	 * Phones take the graphics chip back when they need it. Nothing can be
	 * drawn after that until `revive` has found a new one; it all comes out black.
	 */
	isLost(): boolean {
		if (!this.lost && this.gl?.isContextLost()) this.markLost();
		return this.lost;
	}

	private markLost(): void {
		if (this.lost) return;
		this.lost = true;
		for (const listener of this.lostListeners) listener();
	}

	/** The compositor's own way to the chip, to ask how far it is; null with WebGPU. */
	getGl(): WebGL2RenderingContext | null {
		return this.gl;
	}

	/**
	 * Starts again with a new chip: new canvas, nothing uploaded. False when the
	 * phone doesn't give one, however long it is asked.
	 */
	revive({ patient = false }: { patient?: boolean } = {}): Promise<boolean> {
		this.reviving ??= this.lookForChip(patient).finally(() => {
			this.reviving = null;
		});
		return this.reviving;
	}

	private async lookForChip(patient: boolean): Promise<boolean> {
		const size = this.initializedSize ?? { width: 16, height: 16 };
		this.lost = true;
		for (const pause of patient ? PAUSES_MS : PAUSES_MS.slice(0, 6)) {
			await new Promise((resolve) => setTimeout(resolve, pause));
			try {
				// One that is only out of order has to let go of its memory first.
				this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
				abandonGpu();
				await initializeGpu();
				this.canvas = null;
				this.gl = null;
				this.cache.clear();
				this.lost = false;
				this.ensureInitialized(size);
				if (this.isLost()) continue;
				forgetPictures();
				noteCompositorUse();
				for (const listener of this.canvasListeners) listener();
				return true;
			} catch (error) {
				this.lost = true;
				console.warn("No graphics chip yet:", error);
			}
		}
		return false;
	}

	/** Called when the pictures come out on another canvas. */
	onNewCanvas(listener: () => void): () => void {
		this.canvasListeners.add(listener);
		return () => this.canvasListeners.delete(listener);
	}

	onLost(listener: () => void): () => void {
		this.lostListeners.add(listener);
		return () => this.lostListeners.delete(listener);
	}

	getCanvas(): HTMLCanvasElement {
		if (!this.canvas) {
			throw new Error("Compositor is not initialized");
		}
		return this.canvas;
	}

	syncTextures(textures: TextureUploadDescriptor[]) {
		if (this.isLost()) throw new ChipLost();
		const nextIds = new Set(textures.map((texture) => texture.id));
		for (const previousId of this.cache.keys()) {
			if (!nextIds.has(previousId)) {
				releaseTexture(previousId);
				this.cache.delete(previousId);
			}
		}

		for (const texture of textures) {
			if (texture.kind === "external") {
				this.syncExternalTexture(texture);
			} else {
				this.syncRenderedTexture(texture);
			}
		}
	}

	render(frame: FrameDescriptor) {
		if (this.isLost()) throw new ChipLost();
		renderFrame(frame);
		if (isRenderPerfEnabled()) {
			recordWasmFrameProfile(
				getLastFrameProfile() as Array<{ name: string; durationMs: number }>,
			);
		}
	}

	private syncExternalTexture(texture: ExternalTextureDescriptor) {
		const previous = this.cache.get(texture.id);
		if (
			previous?.kind === "external" &&
			previous.source === texture.source &&
			previous.width === texture.width &&
			previous.height === texture.height
		) {
			incrementCounter({ name: "textureCacheHit" });
			return;
		}

		incrementCounter({ name: "textureUpload" });
		incrementCounter({
			name: "textureUploadPixels",
			by: texture.width * texture.height,
		});
		uploadTexture({
			id: texture.id,
			source: ensureOffscreenCanvas({
				source: texture.source,
				width: texture.width,
				height: texture.height,
				label: `texture upload ${texture.id}`,
			}),
			width: texture.width,
			height: texture.height,
		});
		this.cache.set(texture.id, {
			kind: "external",
			source: texture.source,
			width: texture.width,
			height: texture.height,
		});
	}

	private syncRenderedTexture(texture: RenderedTextureDescriptor) {
		const previous = this.cache.get(texture.id);
		if (
			previous?.kind === "rendered" &&
			previous.contentHash === texture.contentHash &&
			previous.width === texture.width &&
			previous.height === texture.height
		) {
			incrementCounter({ name: "textureCacheHit" });
			return;
		}

		const canvas =
			previous?.kind === "rendered" &&
			previous.width === texture.width &&
			previous.height === texture.height
				? previous.canvas
				: createBackingCanvas({
						width: texture.width,
						height: texture.height,
					});

		const ctx = canvas.getContext("2d");
		if (!ctx) {
			throw new Error(`Failed to get 2d context for texture ${texture.id}`);
		}
		ctx.clearRect(0, 0, texture.width, texture.height);
		try {
			texture.draw(ctx);
		} catch (error) {
			// The layer stays empty; everything else is drawn.
			console.warn("A layer couldn't be drawn:", error);
			ctx.reset();
		}

		incrementCounter({ name: "textureUpload" });
		incrementCounter({
			name: "textureUploadPixels",
			by: texture.width * texture.height,
		});
		uploadTexture({
			id: texture.id,
			source: canvas,
			width: texture.width,
			height: texture.height,
		});
		this.cache.set(texture.id, {
			kind: "rendered",
			canvas,
			contentHash: texture.contentHash,
			width: texture.width,
			height: texture.height,
		});
	}
}

export const wasmCompositor = new WasmCompositor();

function createBackingCanvas({
	width,
	height,
}: {
	width: number;
	height: number;
}): OffscreenCanvas {
	if (typeof OffscreenCanvas === "undefined") {
		throw new Error("OffscreenCanvas is not supported in this environment");
	}
	return new OffscreenCanvas(width, height);
}

function ensureOffscreenCanvas({
	source,
	width,
	height,
	label,
}: {
	source: CanvasImageSource;
	width: number;
	height: number;
	label: string;
}): OffscreenCanvas {
	if (source instanceof OffscreenCanvas) {
		return source;
	}

	if (typeof OffscreenCanvas === "undefined") {
		throw new Error(`OffscreenCanvas is required for ${label}`);
	}

	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext("2d");
	if (!context) {
		throw new Error(`Failed to get 2d context for ${label}`);
	}
	context.clearRect(0, 0, width, height);
	context.drawImage(source, 0, 0, width, height);
	return canvas;
}
