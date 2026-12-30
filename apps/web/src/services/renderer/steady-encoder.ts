// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * A video encoder that survives the chip letting go of it.
 *
 * Phones hand their encoder to whoever needs it (a call, the camera, another
 * app) and some just stall. The browser reports that as an error, or not at
 * all, and an export used to end there. Here finished pictures are passed on
 * in whole groups, each starting with a picture that needs no other one. When
 * the encoder fails, the group it was in is thrown away, a new encoder is
 * opened, and the caller draws again from the group's first frame.
 */
import { EncodedPacket } from "mediabunny";

/** Pictures waiting in the encoder before drawing pauses. */
const MAX_QUEUE = 4;
/** An encoder that gives nothing for this long has stalled. */
const STALL_MS = 20_000;
/** New encoders tried for the same group before giving up. */
const MAX_TRIES = 4;

export type EncodedPicture = { packet: EncodedPacket; meta?: EncodedVideoChunkMetadata };

export interface SteadyEncoderOptions {
	config: VideoEncoderConfig;
	/** Frames from one self-contained picture to the next. */
	groupFrames: number;
	/** Takes finished pictures, in order. */
	deliver: (picture: EncodedPicture) => Promise<void>;
	/** For tests. */
	open?: (init: VideoEncoderInit) => VideoEncoder;
	stallMs?: number;
	pause?: (ms: number) => Promise<void>;
}

export class EncoderFailure extends Error {}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function sameBytes(a: AllowSharedBufferSource | undefined, b: AllowSharedBufferSource | undefined): boolean {
	const bytes = (source: AllowSharedBufferSource | undefined) =>
		source === undefined ? null : ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
	const [x, y] = [bytes(a), bytes(b)];
	if (!x || !y) return x === y;
	return x.length === y.length && x.every((value, i) => value === y[i]);
}

export class SteadyEncoder {
	private encoder: VideoEncoder | null = null;
	private failure: Error | null = null;
	/** The group being encoded, not passed on yet. */
	private group: EncodedPicture[] = [];
	/** Everything before this frame has been passed on. */
	private done = 0;
	/** Which frame a picture is, by its time. */
	private frames = new Map<number, number>();
	private tries = 0;
	private delivery: Promise<void> = Promise.resolve();
	private deliveryError: Error | null = null;
	private decoderConfig: VideoDecoderConfig | null = null;
	/** Ends a wait when the encoder answers. */
	private wake: (() => void) | null = null;

	constructor(private options: SteadyEncoderOptions) {}

	/**
	 * Encodes frame `index` and closes it. Returns the frame to go on with:
	 * the next one, or an earlier one when the encoder had to be opened anew.
	 */
	async add(frame: VideoFrame, index: number): Promise<number> {
		try {
			this.checkDelivery();
			if (this.failure) return await this.startOver();
			const isFirst = !this.encoder;
			this.frames.set(frame.timestamp, index);
			this.encoder ??= this.openEncoder();
			this.encoder.encode(frame, { keyFrame: isFirst || index % this.options.groupFrames === 0 });
		} catch (error) {
			if (this.deliveryError) throw error;
			this.failure ??= error as Error;
			return await this.startOver();
		} finally {
			frame.close();
		}
		if (this.encoder.encodeQueueSize >= MAX_QUEUE) {
			const answered = await this.answer(() => (this.encoder?.encodeQueueSize ?? 0) < MAX_QUEUE);
			if (!answered) this.failure ??= new Error("The encoder stopped answering");
		}
		if (this.failure) return await this.startOver();
		await this.delivery;
		this.checkDelivery();
		return index + 1;
	}

	/** Ends the video of `frames` frames. Returns null when done, or the frame to draw again from. */
	async finish(frames: number): Promise<number | null> {
		if (!this.failure && this.encoder) {
			let flushed = false;
			const flushing = this.encoder.flush().then(
				() => {
					flushed = true;
					this.wake?.();
				},
				(error: Error) => {
					this.failure ??= error;
					this.wake?.();
				},
			);
			if (!(await this.answer(() => flushed))) this.failure ??= new Error("The encoder stopped answering");
			void flushing;
		}
		if (this.failure) return await this.startOver();
		this.passOn(frames);
		await this.delivery;
		this.checkDelivery();
		this.close();
		return null;
	}

	close(): void {
		const encoder = this.encoder;
		this.encoder = null;
		if (encoder && encoder.state !== "closed") {
			try {
				encoder.close();
			} catch {
				// It is gone already.
			}
		}
	}

	private openEncoder(): VideoEncoder {
		const { config, open = (init) => new VideoEncoder(init) } = this.options;
		const encoder: VideoEncoder = open({
			output: (chunk, meta) => {
				if (this.encoder !== encoder) return;
				try {
					this.take(chunk, meta);
				} catch (error) {
					this.deliveryError ??= error as Error;
				}
			},
			error: (error) => {
				if (this.encoder !== encoder) return;
				this.failure ??= error;
				this.wake?.();
			},
		});
		encoder.addEventListener("dequeue", () => this.wake?.());
		encoder.configure(config);
		return encoder;
	}

	private take(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata): void {
		const index = this.frames.get(chunk.timestamp);
		this.frames.delete(chunk.timestamp);
		if (chunk.type === "key" && index !== undefined) this.passOn(index);
		if (meta?.decoderConfig) {
			if (this.decoderConfig && !sameBytes(this.decoderConfig.description, meta.decoderConfig.description)) {
				// The file's description of the picture was written with the first one.
				this.deliveryError ??= new EncoderFailure("The phone changed its video encoder half way");
			}
			this.decoderConfig ??= meta.decoderConfig;
		}
		this.group.push({ packet: EncodedPacket.fromEncodedChunk(chunk), meta });
		this.wake?.();
	}

	/** Passes the group on: all of it is there, up to frame `upTo`. */
	private passOn(upTo: number): void {
		const pictures = this.group;
		this.group = [];
		if (pictures.length === 0) return;
		this.done = upTo;
		this.tries = 0;
		this.delivery = this.delivery.then(async () => {
			for (const picture of pictures) {
				if (this.deliveryError) return;
				try {
					await this.options.deliver(picture);
				} catch (error) {
					this.deliveryError ??= error as Error;
				}
			}
		});
	}

	private checkDelivery(): void {
		if (this.deliveryError) throw this.deliveryError;
	}

	private async startOver(): Promise<number> {
		const reason = this.failure;
		this.close();
		this.group = [];
		this.frames.clear();
		this.failure = null;
		await this.delivery;
		this.checkDelivery();
		if (++this.tries >= MAX_TRIES) {
			throw new EncoderFailure(`The device's video encoder keeps stopping (${reason?.message ?? "no reason given"})`);
		}
		console.warn(`The video encoder stopped at frame ${this.done}; going on with a new one.`, reason);
		await (this.options.pause ?? wait)(250 * 3 ** (this.tries - 1));
		return this.done;
	}

	/** Waits until `ready`, an error, or no sign of life for a while (false). */
	private async answer(ready: () => boolean): Promise<boolean> {
		const stallMs = this.options.stallMs ?? STALL_MS;
		while (!ready() && !this.failure) {
			let timer: ReturnType<typeof setTimeout> | undefined;
			const woken = await new Promise<boolean>((resolve) => {
				this.wake = () => resolve(true);
				timer = setTimeout(() => resolve(false), stallMs);
			});
			clearTimeout(timer);
			this.wake = null;
			if (!woken) return false;
		}
		return !this.failure;
	}
}

/** Whether this encoder really makes pictures: some say yes to a size and then fail. */
export async function encoderWorks(config: VideoEncoderConfig, timeoutMs = 6000): Promise<boolean> {
	if (typeof VideoEncoder === "undefined") return false;
	let encoder: VideoEncoder | null = null;
	try {
		if (!(await VideoEncoder.isConfigSupported(config)).supported) return false;
		const canvas = new OffscreenCanvas(config.width, config.height);
		const context = canvas.getContext("2d");
		if (!context) return false;
		return await new Promise<boolean>((resolve) => {
			const timer = setTimeout(() => resolve(false), timeoutMs);
			const end = (works: boolean) => {
				clearTimeout(timer);
				resolve(works);
			};
			encoder = new VideoEncoder({ output: (_, meta) => meta?.decoderConfig && end(true), error: () => end(false) });
			encoder.configure(config);
			for (let i = 0; i < 3; i++) {
				context.fillStyle = `rgb(${40 + i * 60}, 90, 120)`;
				context.fillRect(0, 0, config.width, config.height);
				const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / (config.framerate ?? 30)), alpha: "discard" });
				encoder.encode(frame, { keyFrame: i === 0 });
				frame.close();
			}
			encoder.flush().then(
				() => end(false),
				() => end(false),
			);
		});
	} catch {
		return false;
	} finally {
		const opened = encoder as VideoEncoder | null;
		if (opened && opened.state !== "closed") opened.close();
	}
}
