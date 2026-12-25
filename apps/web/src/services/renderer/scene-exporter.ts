import { beginCompositorExport } from "./canvas-renderer";
import EventEmitter from "eventemitter3";

import {
	Output,
	Mp4OutputFormat,
	WebMOutputFormat,
	BufferTarget,
	StreamTarget,
	type StreamTargetChunk,
	CanvasSource,
	AudioBufferSource,
	QUALITY_LOW,
	QUALITY_MEDIUM,
	QUALITY_HIGH,
	QUALITY_VERY_HIGH,
	Mp3OutputFormat,
	WavOutputFormat,
} from "mediabunny";
import { registerMp3Encoder } from "@mediabunny/mp3-encoder";
import { GifEncoder } from "@/export/gif";
import type { FrameRate } from "opencut-wasm";
import { mediaTimeToSeconds } from "opencut-wasm";
import { TICKS_PER_SECOND } from "@/wasm";
import { frameRateToFloat } from "@/fps/utils";
import type { RootNode } from "./nodes/root-node";
import type { ExportFormat, ExportQuality } from "@/export";
import { CanvasRenderer } from "./canvas-renderer";
import { SeeThroughRenderer } from "./see-through";

type ExportParams = {
	width: number;
	height: number;
	fps: FrameRate;
	format: ExportFormat;
	quality: ExportQuality;
	shouldIncludeAudio?: boolean;
	audioBuffer?: AudioBuffer;
	/** Write straight to this file instead of building the video in memory. */
	writable?: WritableStream<StreamTargetChunk>;
	/** Leave the background out (WebM keeps what shows through). */
	seeThrough?: boolean;
	/** Output size; frames are scaled from the project size when it differs. */
	outputWidth?: number;
	outputHeight?: number;
};

/**
 * Output size for a target short side ("1080p" = 1080), keeping the canvas
 * shape. `null` keeps the project size. Always even and within what H.264
 * can hold.
 */
export function exportSizeFor({
	width,
	height,
	shortSide,
}: {
	width: number;
	height: number;
	shortSide: number | null | undefined;
}): { width: number; height: number } {
	const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
	const wanted = shortSide && shortSide > 0 ? shortSide / Math.min(width, height) : 1;
	let size = { width: even(width * wanted), height: even(height * wanted) };
	const blocks = blocksOf(size);
	if (blocks > MAX_AVC_BLOCKS) {
		// Larger than any H.264 level allows (a project made from a huge photo).
		const fit = Math.sqrt(MAX_AVC_BLOCKS / blocks) * 0.995;
		size = { width: even(size.width * fit), height: even(size.height * fit) };
	}
	return size;
}

/** 16 x 16 blocks in a frame of H.264 level 5.2 at most (4096 x 2304). */
const MAX_AVC_BLOCKS = 36864;
const blocksOf = ({ width, height }: { width: number; height: number }) =>
	Math.ceil(width / 16) * Math.ceil(height / 16);

/** Progress events per second; per-frame events re-rendered the editor UI thousands of times. */
const PROGRESS_INTERVAL_MS = 250;

/**
 * Prefer the GPU encoder (NVENC, Quick Sync, AMF) when the platform offers one
 * for this exact configuration; otherwise let the browser choose.
 */
async function pickHardwareAcceleration({
	codec,
	width,
	height,
	bitrate,
	framerate,
}: {
	codec: string;
	width: number;
	height: number;
	bitrate: number;
	framerate: number;
}): Promise<"prefer-hardware" | "no-preference"> {
	if (typeof VideoEncoder === "undefined") return "no-preference";
	try {
		const { supported } = await VideoEncoder.isConfigSupported({
			codec,
			width,
			height,
			bitrate,
			framerate,
			hardwareAcceleration: "prefer-hardware",
		});
		return supported ? "prefer-hardware" : "no-preference";
	} catch {
		return "no-preference";
	}
}

/** The lowest H.264 level that fits this size and frame rate (hex, e.g. "28" = 4.0). */
export function avcLevelFor(width: number, height: number, fps: number): string {
	const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
	const rate = mbs * fps;
	const levels: Array<[string, number, number]> = [
		["1f", 3600, 108000], ["20", 5120, 216000], ["28", 8192, 245760], ["2a", 8704, 522240],
		["32", 22080, 589824], ["33", 36864, 983040], ["34", 36864, 2073600],
	];
	for (const [hex, maxFrame, maxRate] of levels) if (mbs <= maxFrame && rate <= maxRate) return hex;
	return "34";
}

/**
 * The first H.264 profile this device can encode at this size (High, then
 * Main, then Baseline), or null. Phones and emulators often lack some.
 */
async function pickAvcCodec(config: { width: number; height: number; bitrate: number; framerate: number }): Promise<{
	codecString: string;
	hardwareAcceleration: "prefer-hardware" | "no-preference";
} | null> {
	if (typeof VideoEncoder === "undefined") return null;
	const level = avcLevelFor(config.width, config.height, config.framerate);
	for (const profile of ["6400", "4d00", "4200", "42e0"]) {
		const codecString = `avc1.${profile}${level}`;
		for (const hardwareAcceleration of ["prefer-hardware", "no-preference"] as const) {
			try {
				const { supported } = await VideoEncoder.isConfigSupported({ codec: codecString, ...config, hardwareAcceleration });
				if (supported) return { codecString, hardwareAcceleration };
			} catch {
				// Try the next one.
			}
		}
	}
	return null;
}

/** Rough bitrate in bits per second for a quality preset at this size and rate. */
export function bitrateFor({
	quality,
	width,
	height,
	fps,
}: {
	quality: ExportQuality;
	width: number;
	height: number;
	fps: number;
}): number {
	const factor = { low: 0.05, medium: 0.08, high: 0.12, very_high: 0.18 }[quality];
	return Math.round(width * height * fps * factor);
}

const qualityMap = {
	low: QUALITY_LOW,
	medium: QUALITY_MEDIUM,
	high: QUALITY_HIGH,
	very_high: QUALITY_VERY_HIGH,
};

export type SceneExporterEvents = {
	progress: [progress: number];
	complete: [buffer: ArrayBuffer];
	error: [error: Error];
	cancelled: [];
};

export class SceneExporter extends EventEmitter<SceneExporterEvents> {
	private renderer: CanvasRenderer;
	private format: ExportFormat;
	private quality: ExportQuality;
	private shouldIncludeAudio: boolean;
	private audioBuffer?: AudioBuffer;
	private writable?: WritableStream<StreamTargetChunk>;
	private outputWidth: number;
	private outputHeight: number;
	private seeThrough: boolean;

	private isCancelled = false;

	constructor({
		width,
		height,
		fps,
		format,
		quality,
		shouldIncludeAudio,
		audioBuffer,
		writable,
		outputWidth,
		outputHeight,
		seeThrough = false,
	}: ExportParams) {
		super();
		this.renderer = new CanvasRenderer({
			width,
			height,
			fps,
		});

		this.format = format;
		this.quality = quality;
		this.shouldIncludeAudio = shouldIncludeAudio ?? false;
		this.audioBuffer = audioBuffer;
		this.writable = writable;
		this.outputWidth = outputWidth ?? width;
		this.outputHeight = outputHeight ?? height;
		this.seeThrough = seeThrough && format === "webm";
	}

	cancel(): void {
		this.isCancelled = true;
	}

	async export({
		rootNode,
	}: {
		rootNode: RootNode;
	}): Promise<ArrayBuffer | null> {
		const done = beginCompositorExport();
		try {
			return await this.exportScene({ rootNode });
		} finally {
			done();
		}
	}

	private async exportScene({
		rootNode,
	}: {
		rootNode: RootNode;
	}): Promise<ArrayBuffer | null> {
		const fps = this.renderer.fps;
		const fpsFloat = frameRateToFloat(fps);
		const ticksPerFrame = Math.round(
			(TICKS_PER_SECOND * fps.denominator) / fps.numerator,
		);
		const frameCount = Math.max(1, Math.floor(rootNode.duration / ticksPerFrame));

		if (this.format === "mp3" || this.format === "wav") {
			return this.exportAudioOnly();
		}
		if (this.format === "gif") {
			return this.exportGif({ rootNode, frameCount: rootNode.duration, fpsFloat });
		}

		const outputFormat =
			this.format === "webm"
				? new WebMOutputFormat()
				: // Index at the end: no second pass over the file and no copy of
					// the whole video in memory when it finishes.
					new Mp4OutputFormat({ fastStart: false });

		const output = new Output({
			format: outputFormat,
			target: this.writable
				? new StreamTarget(this.writable, { chunked: true })
				: new BufferTarget(),
		});

		let codec: "vp9" | "hevc" | "avc" = this.format === "webm" ? "vp9" : this.format === "hevc" ? "hevc" : "avc";
		const encodeConfig = {
			width: this.outputWidth,
			height: this.outputHeight,
			bitrate: bitrateFor({
				quality: this.quality,
				width: this.outputWidth,
				height: this.outputHeight,
				fps: fpsFloat,
			}),
			framerate: fpsFloat,
		};
		let fullCodecString: string | undefined;
		let hardwareAcceleration: "prefer-hardware" | "no-preference";
		if (codec === "avc") {
			const avc = await pickAvcCodec(encodeConfig);
			if (avc) {
				fullCodecString = avc.codecString;
				hardwareAcceleration = avc.hardwareAcceleration;
			} else {
				// No H.264 encoder at all here: VP9 still plays in an MP4 on phones and computers.
				codec = "vp9";
				hardwareAcceleration = await pickHardwareAcceleration({ codec: "vp09.00.40.08", ...encodeConfig });
			}
		} else {
			hardwareAcceleration = await pickHardwareAcceleration({
				codec: codec === "hevc" ? "hvc1.1.6.L150.90" : "vp09.00.40.08",
				...encodeConfig,
			});
		}

		// A different output size is drawn through a scaling canvas on the GPU.
		// Each frame is copied out of the shared compositor the moment it is
		// drawn, so the preview (still live during background exports) can't
		// draw over it before it is encoded.
		const frameCanvas = new OffscreenCanvas(this.outputWidth, this.outputHeight);
		const frameContext = frameCanvas.getContext("2d");
		if (!frameContext) throw new Error("Could not create the export canvas");
		frameContext.imageSmoothingEnabled = true;
		frameContext.imageSmoothingQuality = "high";
		const videoSource = new CanvasSource(frameCanvas, {
			codec,
			bitrate: qualityMap[this.quality],
			// What shows through is a second picture beside the first, which few chips can make.
			hardwareAcceleration: this.seeThrough ? "no-preference" : hardwareAcceleration,
			...(this.seeThrough && { alpha: "keep" }),
			...(fullCodecString ? { fullCodecString } : {}),
		});

		output.addVideoTrack(videoSource, { frameRate: fpsFloat });
		const seeThrough = this.seeThrough ? new SeeThroughRenderer(this.renderer, rootNode, frameCanvas) : null;

		let audioSource: AudioBufferSource | null = null;
		if (this.shouldIncludeAudio && this.audioBuffer) {
			let audioCodec: "aac" | "opus" = this.format === "webm" ? "opus" : "aac";

			if (audioCodec === "aac" && typeof AudioEncoder !== "undefined") {
				const { supported } = await AudioEncoder.isConfigSupported({
					codec: "mp4a.40.2",
					sampleRate: this.audioBuffer.sampleRate,
					numberOfChannels: this.audioBuffer.numberOfChannels,
					bitrate: 192000,
				});
				if (!supported) audioCodec = "opus";
			}

			audioSource = new AudioBufferSource({
				codec: audioCodec,
				bitrate: qualityMap[this.quality],
			});
			output.addAudioTrack(audioSource);
		}

		await output.start();

		// Encode the sound alongside the picture instead of before it.
		let audioDone: Promise<void> = Promise.resolve();
		if (audioSource && this.audioBuffer) {
			const source = audioSource;
			const buffer = this.audioBuffer;
			audioDone = (async () => {
				await source.add(buffer);
				source.close();
			})();
			// Surface a failure at the end rather than as an unhandled rejection.
			audioDone.catch(() => {});
		}

		const cancel = async () => {
			await output.cancel().catch(() => {});
			await this.writable?.abort().catch(() => {});
			this.emit("cancelled");
			return null;
		};

		let lastProgressAt = 0;
		try {
			for (let i = 0; i < frameCount; i++) {
				if (this.isCancelled) return cancel();

				const timeTicks = i * ticksPerFrame;
				const timeSeconds = mediaTimeToSeconds({ time: timeTicks });
				if (seeThrough) {
					await seeThrough.render({ time: timeTicks, target: frameContext });
				} else {
					await this.renderer.render({
						node: rootNode,
						time: timeTicks,
						copyTo: { canvas: frameCanvas, context: frameContext },
					});
				}
				await videoSource.add(timeSeconds, 1 / fpsFloat);

				const now = performance.now();
				if (now - lastProgressAt >= PROGRESS_INTERVAL_MS) {
					lastProgressAt = now;
					this.emit("progress", i / frameCount);
				}
			}

			if (this.isCancelled) return cancel();

			videoSource.close();
			await audioDone;
			await output.finalize();
		} catch (error) {
			// Release the picked file so a half-written video isn't left locked.
			await output.cancel().catch(() => {});
			throw error;
		}
		this.emit("progress", 1);

		if (this.writable) {
			// The file is already on disk; there is nothing to hand back.
			const done = new ArrayBuffer(0);
			this.emit("complete", done);
			return done;
		}

		const buffer = (output.target as BufferTarget).buffer;
		if (!buffer) {
			this.emit("error", new Error("Failed to export video"));
			return null;
		}

		this.emit("complete", buffer);
		return buffer;
	}

	/** Sound only: MP3 (LAME encoder) or WAV, from the mixed timeline audio. */
	private async exportAudioOnly(): Promise<ArrayBuffer | null> {
		if (!this.audioBuffer) {
			this.emit("error", new Error("The project has no sound to export"));
			throw new Error("The project has no sound to export");
		}
		const isMp3 = this.format === "mp3";
		if (isMp3) registerMp3Encoder();
		const output = new Output({
			format: isMp3 ? new Mp3OutputFormat() : new WavOutputFormat(),
			target: this.writable ? new StreamTarget(this.writable, { chunked: true }) : new BufferTarget(),
		});
		const source = new AudioBufferSource(
			isMp3
				? { codec: "mp3", bitrate: this.quality === "low" ? 128_000 : this.quality === "medium" ? 192_000 : 320_000 }
				: { codec: "pcm-s16" },
		);
		output.addAudioTrack(source);
		await output.start();
		this.emit("progress", 0.3);
		await source.add(this.audioBuffer);
		source.close();
		if (this.isCancelled) {
			await output.cancel().catch(() => {});
			this.emit("cancelled");
			return null;
		}
		await output.finalize();
		this.emit("progress", 1);
		const buffer = this.writable ? new ArrayBuffer(0) : (output.target as BufferTarget).buffer;
		if (!buffer) return null;
		this.emit("complete", buffer);
		return buffer;
	}

	/**
	 * Animated GIF: up to 15 fps and 640 px wide (GIFs get huge otherwise),
	 * 256 colours per frame, looping.
	 */
	private async exportGif({
		rootNode,
		frameCount: durationTicks,
		fpsFloat,
	}: {
		rootNode: RootNode;
		frameCount: number;
		fpsFloat: number;
	}): Promise<ArrayBuffer | null> {
		const gifFps = Math.min(15, fpsFloat);
		const maxWidth = 640;
		const scale = Math.min(1, maxWidth / this.outputWidth);
		const width = Math.max(2, Math.round(this.outputWidth * scale));
		const height = Math.max(2, Math.round(this.outputHeight * scale));
		const canvas = new OffscreenCanvas(width, height);
		const context = canvas.getContext("2d", { willReadFrequently: true });
		if (!context) throw new Error("Could not create the GIF canvas");
		context.imageSmoothingQuality = "high";
		const encoder = new GifEncoder(width, height);
		const frames = Math.max(1, Math.floor((durationTicks / TICKS_PER_SECOND) * gifFps));
		let lastProgressAt = 0;
		for (let i = 0; i < frames; i++) {
			if (this.isCancelled) {
				this.emit("cancelled");
				return null;
			}
			const timeTicks = Math.round((i / gifFps) * TICKS_PER_SECOND);
			context.clearRect(0, 0, width, height);
			await this.renderer.render({ node: rootNode, time: timeTicks, copyTo: { canvas, context } });
			encoder.addFrame(context.getImageData(0, 0, width, height).data, 1000 / gifFps);
			const now = performance.now();
			if (now - lastProgressAt >= PROGRESS_INTERVAL_MS) {
				lastProgressAt = now;
				this.emit("progress", i / frames);
				// Let the page breathe between heavy frames.
				await new Promise((resolve) => setTimeout(resolve, 0));
			}
		}
		const blob = encoder.finish();
		if (this.writable) {
			const writer = this.writable.getWriter();
			await writer.write({ type: "write", data: new Uint8Array(await blob.arrayBuffer()), position: 0 });
			await writer.close();
			this.emit("progress", 1);
			const done = new ArrayBuffer(0);
			this.emit("complete", done);
			return done;
		}
		const buffer = await blob.arrayBuffer();
		this.emit("progress", 1);
		this.emit("complete", buffer);
		return buffer;
	}
}
