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
	EncodedVideoPacketSource,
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
import { type Milestone, nextTurn } from "./chip";
import { wasmCompositor } from "./compositor/wasm-compositor";
import { SafeDrawing } from "./safe-drawing";
import { SeeThroughRenderer } from "./see-through";
import { encoderWorks, SteadyEncoder } from "./steady-encoder";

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

/** GIFs are at most this wide. */
const GIF_WIDTH = 640;

export function gifSizeFor({ width, height }: { width: number; height: number }): { width: number; height: number } {
	const scale = Math.min(1, GIF_WIDTH / width);
	return { width: Math.max(2, Math.round(width * scale)), height: Math.max(2, Math.round(height * scale)) };
}

/** 16 x 16 blocks in a frame of H.264 level 5.2 at most (4096 x 2304). */
const MAX_AVC_BLOCKS = 36864;
const blocksOf = ({ width, height }: { width: number; height: number }) =>
	Math.ceil(width / 16) * Math.ceil(height / 16);

/** Progress events per second; per-frame events re-rendered the editor UI thousands of times. */
const PROGRESS_INTERVAL_MS = 300;
/** Drawing without a break for longer than this makes the screen feel stuck. */
const BUSY_MS = 40;
/** Seconds from one self-contained picture to the next. */
const GROUP_SECONDS = 2;
/** The file is written in pieces of this size. */
const WRITE_BYTES = 2 * 1024 * 1024;

/** Pictures the graphics chip may still be busy with while the next one is prepared. */
const PICTURES_AHEAD = 1;

type TrackParams = { output: Output; rootNode: RootNode; fpsFloat: number };

/** The picture of the video. `add` and `finish` can ask for earlier frames again. */
interface PictureTrack {
	/** Draws and encodes frame `index`, at `time` ticks. Returns the frame to go on with. */
	add(index: number, time: number): Promise<number>;
	finish(frames: number): Promise<number | null>;
	close(): void;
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

export interface EncoderChoice {
	codec: "avc" | "hevc" | "vp9";
	config: VideoEncoderConfig;
}

type VideoShape = { width: number; height: number; bitrate: number; framerate: number };

/** The ways to encode this format, best first: the chip's encoder before the processor. */
export function encoderChoices(format: "mp4" | "hevc" | "webm", shape: VideoShape): EncoderChoice[] {
	const choices: EncoderChoice[] = [];
	const add = (codec: EncoderChoice["codec"], codecString: string, more: Partial<VideoEncoderConfig>) => {
		for (const hardwareAcceleration of ["prefer-hardware", "no-preference"] as const) {
			choices.push({ codec, config: { codec: codecString, ...shape, hardwareAcceleration, bitrateMode: "variable", ...more } });
		}
	};
	if (format === "hevc") add("hevc", "hvc1.1.6.L153.90", { hevc: { format: "hevc" } } as Partial<VideoEncoderConfig>);
	if (format !== "webm") {
		const level = avcLevelFor(shape.width, shape.height, shape.framerate);
		// High, then Main, then Baseline: phones and emulators often lack some.
		for (const profile of ["6400", "4d00", "4200", "42e0"]) add("avc", `avc1.${profile}${level}`, { avc: { format: "avc" } });
	}
	// No H.264 encoder at all: VP9 still plays in an MP4 on phones and computers.
	add("vp9", vp9CodecFor(shape), {});
	return choices;
}

/** "vp09.00.40.08" and so on: the lowest VP9 level that fits. */
function vp9CodecFor({ width, height, framerate }: VideoShape): string {
	const rate = width * height * framerate;
	const level = rate <= 36_864_000 ? 31 : rate <= 83_558_400 ? 40 : rate <= 160_432_128 ? 41 : rate <= 311_951_360 ? 50 : rate <= 588_251_136 ? 51 : 52;
	return `vp09.00.${level}.08`;
}

/** The first way that really makes pictures on this device. */
async function pickEncoder(format: "mp4" | "hevc" | "webm", shape: VideoShape): Promise<EncoderChoice> {
	for (const choice of encoderChoices(format, shape)) {
		if (await encoderWorks(choice.config)) return choice;
	}
	throw new Error(`This device can't make a ${shape.width}×${shape.height} video. Choose a smaller size.`);
}

/** Rough bitrate in bits per second for a quality preset at this size and rate. */
export function bitrateFor({
	quality,
	width,
	height,
	fps,
	format = "mp4",
}: {
	quality: ExportQuality;
	width: number;
	height: number;
	fps: number;
	format?: string;
}): number {
	const factor = { low: 0.05, medium: 0.08, high: 0.13, very_high: 0.2 }[quality];
	// The newer formats need less for the same picture; so do frames that differ less.
	const lighter = format === "hevc" || format === "webm" ? 0.65 : 1;
	return Math.round(width * height * Math.min(fps, 30 + (fps - 30) / 2) * factor * lighter);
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
	/** The graphics chip is away; it goes on when it is back. */
	waiting: [waiting: boolean];
	cancelled: [];
};

export class SceneExporter extends EventEmitter<SceneExporterEvents> {
	private renderer: CanvasRenderer;
	private format: ExportFormat;
	private quality: ExportQuality;
	private shouldIncludeAudio: boolean;
	private audioBuffer?: AudioBuffer;
	private writable?: WritableStream<StreamTargetChunk>;
	private seeThrough: boolean;

	private isCancelled = false;
	private drawing = new SafeDrawing({
		isCancelled: () => this.isCancelled,
		onWaiting: (waiting) => this.emit("waiting", waiting),
	});

	constructor({
		width,
		height,
		fps,
		format,
		quality,
		shouldIncludeAudio,
		audioBuffer,
		writable,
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
				? new StreamTarget(this.writable, { chunked: true, chunkSize: WRITE_BYTES })
				: new BufferTarget(),
		});

		const video = this.seeThrough
			? this.seeThroughTrack({ output, rootNode, fpsFloat })
			: await this.videoTrack({ output, rootNode, fpsFloat });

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
			video.close();
			await output.cancel().catch(() => {});
			await this.writable?.abort().catch(() => {});
			this.emit("cancelled");
			return null;
		};

		let lastProgressAt = 0;
		let lastPauseAt = performance.now();
		let furthest = 0;
		try {
			let i = 0;
			for (;;) {
				while (i < frameCount) {
					if (this.isCancelled) return cancel();
					i = await video.add(i, i * ticksPerFrame);

					const now = performance.now();
					if (now - lastProgressAt >= PROGRESS_INTERVAL_MS) {
						lastProgressAt = now;
						// Frames made again don't take the bar back.
						furthest = Math.max(furthest, i / frameCount);
						this.emit("progress", furthest);
					}
					// Taps and the screen get their turn, however fast the encoder is.
					if (now - lastPauseAt >= BUSY_MS) {
						await nextTurn();
						lastPauseAt = performance.now();
					}
				}
				if (this.isCancelled) return cancel();
				const again = await video.finish(frameCount);
				if (again === null) break;
				i = again;
			}
			await audioDone;
			await output.finalize();
		} catch (error) {
			// Release the picked file so a half-written video isn't left locked.
			video.close();
			await output.cancel().catch(() => {});
			await this.writable?.abort().catch(() => {});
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

	/** The picture of an ordinary export: frames go straight from the renderer to the encoder. */
	private async videoTrack({ output, rootNode, fpsFloat }: TrackParams): Promise<PictureTrack> {
		const { width, height } = this.renderer;
		const { codec, config } = await pickEncoder(this.format === "webm" || this.format === "hevc" ? this.format : "mp4", {
			width,
			height,
			bitrate: bitrateFor({ quality: this.quality, width, height, fps: fpsFloat, format: this.format }),
			framerate: fpsFloat,
		});
		const source = new EncodedVideoPacketSource(codec);
		output.addVideoTrack(source, { frameRate: fpsFloat });
		const encoder = new SteadyEncoder({
			config,
			groupFrames: Math.max(1, Math.round(fpsFloat * GROUP_SECONDS)),
			deliver: ({ packet, meta }) => source.add(packet, meta),
		});
		/** Drawn, but perhaps not finished by the chip yet. */
		const drawn: Array<{ index: number; frame: VideoFrame; work: Milestone }> = [];
		const throwAway = () => {
			for (const { frame } of drawn.splice(0)) frame.close();
		};
		/**
		 * Gives the oldest picture to the encoder once the chip has finished it. Waiting
		 * for it keeps the pictures of a heavy project from piling up until the phone has no
		 * memory left. Returns null, or the frame to draw again from.
		 */
		const passOn = async (): Promise<number | null> => {
			const [first] = drawn;
			if (!(await first.work.reached())) {
				throwAway();
				// Unless there is a new chip already: the picture after it found that out.
				if (first.work.gl === wasmCompositor.getGl()) await this.drawing.startAgain();
				return first.index;
			}
			this.drawing.succeeded();
			drawn.shift();
			const next = await encoder.add(first.frame, first.index);
			if (next === first.index + 1) return null;
			throwAway();
			return next;
		};
		return {
			add: async (index, time) => {
				let frame: VideoFrame | null = null;
				const whole = await this.drawing.draw(async () => {
					frame?.close();
					frame = null;
					await this.renderer.render({ node: rootNode, time });
					// Taken in the same step as it was drawn, before the preview can draw over it.
					frame = new VideoFrame(wasmCompositor.getCanvas(), {
						timestamp: Math.round(mediaTimeToSeconds({ time }) * 1e6),
						duration: Math.round(1e6 / fpsFloat),
						alpha: "discard",
					});
				});
				if (!frame) return index;
				if (!whole) {
					(frame as VideoFrame).close();
					return index;
				}
				drawn.push({ index, frame, work: this.drawing.mark() });
				if (drawn.length <= PICTURES_AHEAD) return index + 1;
				return (await passOn()) ?? index + 1;
			},
			finish: async (frames) => {
				while (drawn.length > 0) {
					const again = await passOn();
					if (again !== null) return again;
				}
				const again = await encoder.finish(frames);
				if (again === null) source.close();
				return again;
			},
			close: () => {
				throwAway();
				encoder.close();
			},
		};
	}

	/** What shows through is a second picture beside the first, which few chips can make. */
	private seeThroughTrack({ output, rootNode, fpsFloat }: TrackParams): PictureTrack {
		const canvas = new OffscreenCanvas(this.renderer.width, this.renderer.height);
		const target = canvas.getContext("2d");
		if (!target) throw new Error("Could not create the export canvas");
		const pictures = new SeeThroughRenderer(this.renderer, rootNode, canvas);
		const source = new CanvasSource(canvas, {
			codec: "vp9",
			bitrate: qualityMap[this.quality],
			hardwareAcceleration: "no-preference",
			alpha: "keep",
		});
		output.addVideoTrack(source, { frameRate: fpsFloat });
		return {
			add: async (index, time) => {
				if (!(await this.drawing.draw(() => pictures.render({ time, target })))) return index;
				this.drawing.succeeded();
				await source.add(mediaTimeToSeconds({ time }), 1 / fpsFloat);
				return index + 1;
			},
			finish: async () => {
				source.close();
				return null;
			},
			close: () => {},
		};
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
	 * Animated GIF: up to 15 fps (GIFs get huge otherwise), 256 colours per
	 * frame, looping.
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
		const { width, height } = this.renderer;
		const canvas = new OffscreenCanvas(width, height);
		const context = canvas.getContext("2d", { willReadFrequently: true });
		if (!context) throw new Error("Could not create the GIF canvas");
		const encoder = new GifEncoder(width, height);
		const frames = Math.max(1, Math.floor((durationTicks / TICKS_PER_SECOND) * gifFps));
		let lastProgressAt = 0;
		for (let i = 0; i < frames; i++) {
			if (this.isCancelled) {
				this.emit("cancelled");
				return null;
			}
			const timeTicks = Math.round((i / gifFps) * TICKS_PER_SECOND);
			const whole = await this.drawing.draw(async () => {
				context.clearRect(0, 0, width, height);
				await this.renderer.render({ node: rootNode, time: timeTicks, copyTo: { canvas, context } });
			});
			if (!whole) continue;
			this.drawing.succeeded();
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
