// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/// <reference lib="webworker" />
/**
 * Removes the background of a photo (to a PNG) or a video (to a transparent
 * WebM that keeps the sound), away from the screen thread. The model looks at
 * a small copy of each frame; its mask is scaled up onto the full frame.
 */
import { env, pipeline, RawImage } from "@huggingface/transformers";
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Output, WebMOutputFormat, canEncodeVideo } from "mediabunny";
import type { CutoutModel } from "./models";

env.allowLocalModels = false;
env.useBrowserCache = true;

export type CutoutRequest =
	| { type: "image"; file: Blob; model: CutoutModel; device: "wasm" | "webgpu" }
	| {
			type: "video";
			file: Blob;
			model: CutoutModel;
			device: "wasm" | "webgpu";
			start: number;
			end: number;
			maxSize: number;
			/** The model looks at frames this big (smaller = faster). */
			inputSize: number;
			/** Run the model on every Nth frame; the frames between reuse its mask. */
			every: number;
		};

export type CutoutMessage =
	| { type: "download"; loaded: number; total: number }
	| { type: "working"; progress: number }
	| { type: "image"; png: Blob }
	| { type: "video"; data: ArrayBuffer; hasAudio: boolean }
	| { type: "error"; message: string };

type Segmenter = (image: RawImage) => Promise<RawImage>;

const post = (message: CutoutMessage, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer);

let loaded: { key: string; run: Segmenter } | null = null;

async function load(model: CutoutModel, device: "wasm" | "webgpu"): Promise<Segmenter> {
	const key = `${model.repo}|${device}`;
	if (loaded?.key === key) return loaded.run;
	const make = () =>
		pipeline("background-removal", model.repo, {
			device,
			dtype: model.dtype,
			progress_callback: (info: { status: string; loaded?: number; total?: number }) => {
				if (info.status === "progress_total" && info.total) post({ type: "download", loaded: info.loaded ?? 0, total: info.total });
			},
		});
	let run: Segmenter | null = null;
	for (let attempt = 0; !run; attempt++) {
		try {
			run = (await make()) as unknown as Segmenter;
		} catch (error) {
			const busy = /\b(429|503)\b/.test(error instanceof Error ? error.message : String(error));
			if (!busy || attempt >= 3) throw error;
			await new Promise((resolve) => setTimeout(resolve, 5000 * (attempt + 1)));
		}
	}
	loaded = { key, run };
	return run;
}

/**
 * The model's own resizing decides how much work each picture is (MODNet
 * scales the shortest side to 512): videos ask for less, so frames go faster.
 */
function setModelInputSize(run: Segmenter, model: CutoutModel, size: number): void {
	const processor = (run as unknown as { processor?: { image_processor?: { size?: unknown }; feature_extractor?: { size?: unknown } } }).processor;
	const target = processor?.image_processor ?? processor?.feature_extractor;
	if (!target) return;
	target.size = model.id === "people" ? { shortest_edge: size } : { height: size, width: size };
}

/** Cuts one picture: the model sees a small copy, the mask goes onto the full one. */
class Cutter {
	private small: OffscreenCanvas;
	private mask: OffscreenCanvas;
	private out: OffscreenCanvas;
	private previous: Uint8ClampedArray | null = null;

	constructor(
		private run: Segmenter,
		private width: number,
		private height: number,
		inputSize: number,
		/** Videos: soften flicker by blending each mask with the last one. */
		private smooth: boolean,
	) {
		const scale = Math.min(1, inputSize / Math.max(width, height));
		const sw = Math.max(16, Math.round(width * scale));
		const sh = Math.max(16, Math.round(height * scale));
		this.small = new OffscreenCanvas(sw, sh);
		this.mask = new OffscreenCanvas(sw, sh);
		this.out = new OffscreenCanvas(width, height);
	}

	async cut(
		source: CanvasImageSource | { draw: (ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void },
		reuseMask = false,
	): Promise<OffscreenCanvas> {
		const sctx = this.small.getContext("2d", { willReadFrequently: true });
		const octx = this.out.getContext("2d");
		const mctx = this.mask.getContext("2d");
		if (!sctx || !octx || !mctx) throw new Error("Canvas is not available");
		const draw = (ctx: OffscreenCanvasRenderingContext2D, w: number, h: number) => {
			if ("draw" in source && typeof source.draw === "function") source.draw(ctx, 0, 0, w, h);
			else ctx.drawImage(source as CanvasImageSource, 0, 0, w, h);
		};
		if (reuseMask && this.previous) return this.compose(draw, octx);
		sctx.clearRect(0, 0, this.small.width, this.small.height);
		draw(sctx, this.small.width, this.small.height);
		const result = await this.run(RawImage.fromCanvas(this.small));
		// The model gives the picture with its mask as alpha; keep only the mask.
		const alpha = new Uint8ClampedArray(this.small.width * this.small.height * 4);
		const channels = result.channels;
		const src = result.data;
		for (let i = 0, p = 0; p < alpha.length; i++, p += 4) {
			let a = channels === 4 ? src[i * 4 + 3] : src[i * channels];
			if (this.previous && this.smooth) a = Math.round(a * 0.7 + this.previous[p + 3] * 0.3);
			alpha[p] = alpha[p + 1] = alpha[p + 2] = 255;
			alpha[p + 3] = a;
		}
		if (this.smooth || !this.previous) this.previous = alpha;
		mctx.putImageData(new ImageData(alpha, this.small.width, this.small.height), 0, 0);
		return this.compose(draw, octx);
	}

	/** The full frame, keeping only what the mask keeps. */
	private compose(
		draw: (ctx: OffscreenCanvasRenderingContext2D, w: number, h: number) => void,
		octx: OffscreenCanvasRenderingContext2D,
	): OffscreenCanvas {
		octx.globalCompositeOperation = "copy";
		draw(octx, this.width, this.height);
		octx.globalCompositeOperation = "destination-in";
		octx.imageSmoothingQuality = "high";
		octx.drawImage(this.mask, 0, 0, this.width, this.height);
		octx.globalCompositeOperation = "source-over";
		return this.out;
	}
}

async function cutImage(request: Extract<CutoutRequest, { type: "image" }>, run: Segmenter): Promise<void> {
	setModelInputSize(run, request.model, request.model.inputSize);
	const bitmap = await createImageBitmap(request.file);
	try {
		post({ type: "working", progress: 0.5 });
		const cutter = new Cutter(run, bitmap.width, bitmap.height, request.model.inputSize, false);
		const canvas = await cutter.cut(bitmap);
		const png = await canvas.convertToBlob({ type: "image/png" });
		post({ type: "image", png });
	} finally {
		bitmap.close();
	}
}

async function cutVideo(request: Extract<CutoutRequest, { type: "video" }>, run: Segmenter): Promise<void> {
	const input = new Input({ source: new BlobSource(request.file), formats: ALL_FORMATS });
	const track = await input.getPrimaryVideoTrack();
	if (!track) throw new Error("This file has no video");
	const scale = Math.min(1, request.maxSize / Math.max(track.displayWidth, track.displayHeight));
	const width = Math.max(2, Math.round((track.displayWidth * scale) / 2) * 2);
	const height = Math.max(2, Math.round((track.displayHeight * scale) / 2) * 2);
	if (!(await canEncodeVideo("vp9", { width, height }))) throw new Error("This device can't make transparent videos");
	setModelInputSize(run, request.model, request.inputSize);
	const cutter = new Cutter(run, width, height, request.inputSize, true);
	const total = Math.max(1, Math.round((request.end - request.start) * 30));
	let frame = 0;
	const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
	const conversion = await Conversion.init({
		input,
		output,
		trim: { start: request.start, end: request.end },
		video: {
			codec: "vp9",
			alpha: "keep",
			bitrate: 4_000_000,
			frameRate: 30,
			forceTranscode: true,
			processedWidth: width,
			processedHeight: height,
			process: async (sample) => {
				const reuse = frame % Math.max(1, request.every) !== 0;
				const canvas = await cutter.cut(sample as unknown as Parameters<Cutter["cut"]>[0], reuse);
				frame++;
				if (frame % 3 === 0) post({ type: "working", progress: Math.min(0.99, frame / total) });
				return canvas;
			},
		},
	});
	if (!conversion.isValid) throw new Error("This video can't be converted here");
	await conversion.execute();
	const data = (output.target as BufferTarget).buffer;
	if (!data) throw new Error("Nothing was written");
	const hasAudio = conversion.utilizedTracks.some((t) => t.type === "audio");
	post({ type: "video", data, hasAudio }, [data]);
}

self.onmessage = async (event: MessageEvent<CutoutRequest>) => {
	const request = event.data;
	try {
		let run: Segmenter;
		try {
			run = await load(request.model, request.device);
		} catch (error) {
			// The graphics card can't run it: the processor always can.
			if (request.device !== "webgpu") throw error;
			loaded = null;
			run = await load(request.model, "wasm");
		}
		post({ type: "working", progress: 0 });
		if (request.type === "image") await cutImage(request, run);
		else await cutVideo(request, run);
	} catch (error) {
		post({ type: "error", message: error instanceof Error ? error.message : String(error) });
	}
};
