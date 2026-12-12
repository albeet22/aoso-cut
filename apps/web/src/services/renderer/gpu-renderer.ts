import {
	applyEffectPasses,
	applyMaskFeather as applyMaskFeatherWasm,
	initializeGpu,
} from "opencut-wasm";
import { noteCompositorUse } from "./compositor/usage";
import type { EffectPass, EffectUniformValue } from "@/effects/types";

let gpuAvailable = false;

/** What the GPU set-up found, for diagnostics (window.__aosoGpu). */
const gpuState: { webgpu: "unchecked" | "usable" | "hidden" | "absent"; why?: string; ready?: boolean; error?: string } = { webgpu: "unchecked" };
if (typeof window !== "undefined") (window as unknown as { __aosoGpu?: typeof gpuState }).__aosoGpu = gpuState;
let initPromise: Promise<void> | null = null;

/**
 * Some browsers (Android WebViews especially) report WebGPU but cannot draw
 * with it on a canvas. Check that a WebGPU canvas really works; if not, hide
 * WebGPU so the renderer takes its WebGL path instead of showing nothing.
 */
async function ensureUsableWebGpu(): Promise<void> {
	const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown>; getPreferredCanvasFormat?(): string } };
	if (!nav.gpu) {
		gpuState.webgpu = "absent";
		return;
	}
	gpuState.webgpu = "usable";
	const hide = (why: string) => {
		gpuState.webgpu = "hidden";
		gpuState.why = why;
		console.warn(`WebGPU is not usable here (${why}); using WebGL.`);
		try {
			// Kept for work that doesn't draw on a canvas (automatic captions).
			(window as unknown as { __aosoHiddenGpu?: unknown }).__aosoHiddenGpu = nav.gpu;
			Object.defineProperty(navigator, "gpu", { value: undefined, configurable: true });
		} catch {
			// Nothing else to do: the renderer will try WebGPU.
		}
	};
	try {
		const adapter = (await Promise.race([nav.gpu.requestAdapter(), new Promise((r) => setTimeout(() => r("timeout"), 4000))])) as {
			requestDevice(): Promise<{ destroy?(): void }>;
		} | null | "timeout";
		if (!adapter) return hide("no adapter");
		if (adapter === "timeout") return hide("adapter timed out");
		const device = await adapter.requestDevice();
		const canvas = document.createElement("canvas");
		canvas.width = 4;
		canvas.height = 4;
		const context = canvas.getContext("webgpu") as { configure(o: unknown): void } | null;
		if (!context) {
			device.destroy?.();
			return hide("no canvas context");
		}
		context.configure({ device, format: nav.gpu.getPreferredCanvasFormat?.() ?? "bgra8unorm", alphaMode: "premultiplied" });
		device.destroy?.();
	} catch (error) {
		hide(error instanceof Error ? error.message : String(error));
	}
}

export function initializeGpuRenderer(): Promise<void> {
	if (!initPromise) {
		initPromise = ensureUsableWebGpu()
			.then(() => initializeGpu())
			.then(() => {
				gpuAvailable = true;
				gpuState.ready = true;
			})
			.catch((error: unknown) => {
				gpuAvailable = false;
				const message = error instanceof Error ? error.message : String(error);
				gpuState.ready = false;
				gpuState.error = message;
				console.warn(`GPU renderer unavailable: ${message}`);
			});
	}
	return initPromise;
}

export function isGpuAvailable(): boolean {
	return gpuAvailable;
}

export const gpuRenderer = {
	applyEffect({
		source,
		width,
		height,
		passes,
	}: {
		source: OffscreenCanvas;
		width: number;
		height: number;
		passes: EffectPass[];
	}): OffscreenCanvas {
		if (passes.length === 0 || !gpuAvailable) {
			return source;
		}

		noteCompositorUse();
		return applyEffectPasses({
			source,
			width,
			height,
			passes: serializeEffectPasses(passes),
		});
	},

	applyMaskFeather({
		maskCanvas,
		width,
		height,
		feather,
	}: {
		maskCanvas: OffscreenCanvas;
		width: number;
		height: number;
		feather: number;
	}): OffscreenCanvas {
		if (!gpuAvailable) {
			return maskCanvas;
		}

		noteCompositorUse();
		return applyMaskFeatherWasm({
			mask: maskCanvas,
			width,
			height,
			feather,
		});
	},
};

function serializeEffectPasses(passes: EffectPass[]) {
	return passes.map((pass) => ({
		shader: pass.shader,
		uniforms: Object.entries(pass.uniforms).map(([name, value]) => ({
			name,
			value: normalizeUniformValue(value),
		})),
	}));
}

function normalizeUniformValue(value: EffectUniformValue): number[] {
	return typeof value === "number" ? [value] : value;
}
