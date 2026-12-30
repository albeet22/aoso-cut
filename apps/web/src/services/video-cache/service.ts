import { measureSpanAsync } from "@/diagnostics/render-perf";
import { onNewChip } from "@/services/renderer/chip";
import { noteUnreadable } from "@/services/renderer/problems";
import { isPhoneLayout } from "@/utils/phone";
import { ALL_FORMATS, BlobSource, Input, type InputVideoTrack, type VideoSample, VideoSampleSink } from "mediabunny";

/**
 * Decoded-frame cache used by the preview and the exporter.
 *
 * Playback smoothness comes from three things here:
 *  - Each clip gets its own decoding stream (keyed by `streamKey`), so two
 *    clips that use the same file (split clips, transitions, the blurred
 *    background) never fight over one decoder and force constant seeks.
 *  - Every stream reads several frames ahead in the background, so a frame
 *    is usually ready before the renderer asks for it.
 *  - Frames are decoded at the size they are shown at (`maxSize`), which makes
 *    decoding, copying and uploading each one much cheaper.
 *
 * And it stays within what the device has: how many frames wait ready depends
 * on their size, clips that are over let go of their decoder (phones have only
 * a few), and a decoder that fails or stalls is opened again.
 */

export interface DecodedFrame {
	canvas: OffscreenCanvas;
	/** Seconds. */
	timestamp: number;
	duration: number;
}

/** Frames buffered ahead of the one on screen, at most and at least. */
const MOST_AHEAD = 10;
const LEAST_AHEAD = 2;
/** Memory for the frames of one stream. */
const STREAM_BYTES = 220 * 1024 * 1024;
const PHONE_STREAM_BYTES = 56 * 1024 * 1024;
/** Canvases beyond the frames ahead: the one shown, the one before it, one being drawn. */
const SPARE_CANVASES = 3;
/** Within this distance ahead we decode forward instead of seeking. */
const FORWARD_WINDOW_SECONDS = 2.5;
/** Streams beyond this count are closed, least recently used first, unless the picture needs them. */
const MAX_STREAMS = 12;
const PHONE_MAX_STREAMS = 4;
/** A decoder that gives nothing for this long has stalled. */
const STALL_MS = 15_000;
/** Decoders opened again for one moment of a video before it is passed over. */
const MAX_TRIES = 3;
/** How much of a video is passed over when a moment can't be read. */
const SKIP_SECONDS = 0.5;

interface MediaInput {
	input: Input;
	track: InputVideoTrack;
	/** Has see-through parts (a moving GIF or sticker video). */
	transparent: boolean;
	displayWidth: number;
	displayHeight: number;
}

interface FrameStream {
	key: string;
	sink: VideoSampleSink;
	width: number;
	height: number;
	transparent: boolean;
	/** Smaller than the video by more than half: averaged instead of picked. */
	smooth: boolean;
	canvases: Array<OffscreenCanvas | undefined>;
	nextCanvas: number;
	ahead: number;
	iterator: AsyncGenerator<VideoSample, void, unknown> | null;
	/** Bumped on every seek, so stale reads from an old iterator are ignored. */
	generation: number;
	current: DecodedFrame | null;
	queue: DecodedFrame[];
	ended: boolean;
	/** What stopped the reading, until the decoder is opened again. */
	failure: unknown;
	/** Nothing is read between these moments: it couldn't be. */
	skip: { from: number; to: number } | null;
	/** The canvas given out before the current one: it may still be in use. */
	shown: OffscreenCanvas | null;
	closed: boolean;
	/** Serialises every read from the iterator. */
	lock: Promise<void>;
	filling: boolean;
	/** The picture (see nextPicture) it was last used for. */
	lastUsed: number;
	/** Serialises getFrame calls for this stream. */
	chain: Promise<unknown>;
	/** Latest request id; older queued requests are answered from cache. */
	requestId: number;
}

function covers(frame: DecodedFrame, time: number): boolean {
	return time >= frame.timestamp && time < frame.timestamp + frame.duration;
}

/** How many frames of this size may wait ready. */
export function framesAhead({ width, height, bytes }: { width: number; height: number; bytes: number }): number {
	const fit = Math.floor(bytes / (width * height * 4)) - SPARE_CANVASES;
	return Math.max(LEAST_AHEAD, Math.min(MOST_AHEAD, fit));
}

export class VideoCache {
	private inputs = new Map<string, Promise<MediaInput>>();
	private streams = new Map<string, FrameStream>();
	private streamInits = new Map<string, Promise<FrameStream>>();
	/** Counts the pictures drawn, to tell which streams are still in use. */
	private picture = 0;
	private exporting = false;

	/** Call before each picture is drawn. */
	nextPicture(): void {
		this.picture++;
		if (!this.exporting) return;
		// An export only goes forward: a clip that isn't in the last pictures is over.
		for (const stream of [...this.streams.values()]) {
			if (this.picture - stream.lastUsed > 3) this.closeStream(stream);
		}
	}

	/** An export needs the decoders and the memory for itself. */
	beginExport(): void {
		this.exporting = true;
		this.closeStreams();
	}

	endExport(): void {
		this.exporting = false;
		this.closeStreams();
	}

	async getFrameAt({
		mediaId,
		file,
		time,
		streamKey,
		maxSize,
	}: {
		mediaId: string;
		file: File;
		time: number;
		/** Identifies the consumer (e.g. the timeline clip). */
		streamKey?: string;
		/** Cap on the decoded frame's longest side; omit for full size. */
		maxSize?: number;
	}): Promise<DecodedFrame | null> {
		let stream: FrameStream;
		try {
			stream = await this.getStream({ mediaId, file, streamKey, maxSize });
		} catch {
			if (this.exporting) noteUnreadable(file.name);
			return null;
		}
		stream.lastUsed = this.picture;

		// Only the latest request per stream matters; earlier ones that are
		// still waiting just get whatever frame is current.
		const requestId = ++stream.requestId;
		const run = stream.chain.then(async () => {
			const superseded = requestId !== stream.requestId;
			if (superseded && stream.current && !this.exporting) {
				return stream.current;
			}
			const before = stream.current?.canvas ?? null;
			const frame = await this.frameFor({ stream, time, name: file.name });
			if (frame && frame.canvas !== before) stream.shown = before;
			return frame;
		});
		stream.chain = run.catch(() => {});
		return run;
	}

	/**
	 * The frame at `time` and the one after it (if already decoded), for
	 * blending between them in slow motion.
	 */
	async getFramePairAt(params: {
		mediaId: string;
		file: File;
		time: number;
		streamKey?: string;
		maxSize?: number;
	}): Promise<{ frame: DecodedFrame; next: DecodedFrame | null } | null> {
		const frame = await this.getFrameAt(params);
		if (!frame) return null;
		const stream = this.streams.get(streamKeyOf(params));
		// The file has to have it before the export can do without waiting.
		if (stream && this.exporting && stream.queue.length === 0 && !stream.ended) await this.readOne(stream);
		const next = stream?.queue.find((f) => f.timestamp > frame.timestamp + 1e-6) ?? null;
		return { frame, next };
	}

	private async frameFor({ stream, time, name }: { stream: FrameStream; time: number; name: string }): Promise<DecodedFrame | null> {
		if (stream.skip && time >= stream.skip.from && time < stream.skip.to) return stream.current;
		if (stream.current && covers(stream.current, time)) {
			this.fill(stream);
			return stream.current;
		}

		const ahead =
			stream.iterator &&
			!stream.failure &&
			stream.current &&
			time > stream.current.timestamp &&
			time < stream.current.timestamp + FORWARD_WINDOW_SECONDS;

		if (ahead) {
			const frame = await measureSpanAsync({ name: "video.advance", fn: () => this.advanceTo({ stream, time }) });
			if (frame) {
				this.fill(stream);
				return frame;
			}
		}

		for (let attempt = 1; ; attempt++) {
			const frame = await measureSpanAsync({ name: "video.seek", fn: () => this.seek({ stream, time }) });
			if (!stream.failure) {
				this.fill(stream);
				return frame;
			}
			console.warn(`Reading ${name} at ${time.toFixed(2)} s failed (${attempt}/${MAX_TRIES}):`, stream.failure);
			if (attempt >= MAX_TRIES) break;
			// Another app may be using the decoder just now.
			if (this.exporting) await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
		}
		// This moment can't be read: the picture before it stays until the next one that can.
		if (this.exporting) noteUnreadable(name);
		stream.skip = { from: time, to: time + SKIP_SECONDS };
		return stream.current;
	}

	/** Consume buffered / newly decoded frames until one covers `time`. Null when it has to seek. */
	private async advanceTo({ stream, time }: { stream: FrameStream; time: number }): Promise<DecodedFrame | null> {
		const generation = stream.generation;
		for (;;) {
			while (stream.queue.length > 0) {
				const next = stream.queue[0];
				if (next.timestamp > time) {
					// Gap in the stream (variable frame rate): keep showing the
					// latest frame that started before `time`.
					return stream.current;
				}
				stream.queue.shift();
				stream.current = next;
				if (covers(next, time)) {
					return next;
				}
			}
			if (stream.ended) {
				return stream.current;
			}
			const got = await this.readOne(stream);
			if (stream.generation !== generation || stream.failure) return null;
			if (!got) return stream.current;
		}
	}

	private async seek({ stream, time }: { stream: FrameStream; time: number }): Promise<DecodedFrame | null> {
		stream.generation++;
		const generation = stream.generation;
		await stream.lock;
		if (stream.closed || stream.generation !== generation) return stream.current;

		if (stream.iterator) {
			void stream.iterator.return().catch(() => {});
		}
		stream.queue = [];
		stream.ended = false;
		stream.failure = null;
		stream.iterator = stream.sink.samples(Math.max(0, time));

		const got = await this.readOne(stream);
		if (!got || stream.generation !== generation) {
			return stream.current;
		}
		const first = stream.queue.shift() ?? null;
		if (first) stream.current = first;
		return stream.current;
	}

	/** Read one frame from the iterator into the queue. */
	private readOne(stream: FrameStream): Promise<boolean> {
		const generation = stream.generation;
		const read = stream.lock.then(async () => {
			if (!stream.iterator || stream.ended || stream.failure || stream.generation !== generation) {
				return false;
			}
			const iterator = stream.iterator;
			let sample: VideoSample | null;
			try {
				sample = await nextSample(iterator);
			} catch (error) {
				if (stream.iterator === iterator) {
					stream.failure = error ?? new Error("The video couldn't be decoded");
					stream.iterator = null;
					void iterator.return().catch(() => {});
				}
				return false;
			}
			if (stream.generation !== generation || stream.iterator !== iterator) {
				sample?.close();
				return false;
			}
			if (!sample) {
				stream.ended = true;
				return false;
			}
			stream.queue.push(drawSample(stream, sample));
			return true;
		});
		stream.lock = read.then(
			() => {},
			() => {},
		);
		return read;
	}

	/** Keep the read-ahead buffer topped up in the background. */
	private fill(stream: FrameStream): void {
		if (stream.filling) return;
		stream.filling = true;
		const generation = stream.generation;
		void (async () => {
			try {
				while (
					stream.generation === generation &&
					!stream.ended &&
					stream.iterator &&
					stream.queue.length < stream.ahead
				) {
					const got = await this.readOne(stream);
					if (!got) break;
				}
			} finally {
				stream.filling = false;
			}
		})();
	}

	private getInput({ mediaId, file }: { mediaId: string; file: File }): Promise<MediaInput> {
		const existing = this.inputs.get(mediaId);
		if (existing) return existing;

		const created = (async () => {
			const input = new Input({
				source: new BlobSource(file),
				formats: ALL_FORMATS,
			});
			try {
				const track = await input.getPrimaryVideoTrack();
				if (!track) throw new Error("No video track found");
				if (!(await track.canDecode())) {
					throw new Error("Video codec not supported for decoding");
				}
				const transparent = await track.canBeTransparent().catch(() => false);
				return {
					input,
					track,
					transparent,
					displayWidth: track.displayWidth,
					displayHeight: track.displayHeight,
				};
			} catch (error) {
				input.dispose();
				throw error;
			}
		})();
		this.inputs.set(mediaId, created);
		created.catch((error) => {
			console.error(`Failed to open video ${mediaId}:`, error);
			this.inputs.delete(mediaId);
		});
		return created;
	}

	private async getStream({
		mediaId,
		file,
		streamKey,
		maxSize,
	}: {
		mediaId: string;
		file: File;
		streamKey?: string;
		maxSize?: number;
	}): Promise<FrameStream> {
		const key = streamKeyOf({ mediaId, streamKey, maxSize });
		const existing = this.streams.get(key);
		if (existing) return existing;
		const pending = this.streamInits.get(key);
		if (pending) return pending;

		const init = (async () => {
			const media = await this.getInput({ mediaId, file });
			const longest = Math.max(media.displayWidth, media.displayHeight);
			const scale = maxSize && longest > maxSize ? maxSize / longest : 1;
			const width = scale < 1 ? Math.max(2, Math.round(media.displayWidth * scale)) : media.displayWidth;
			const height = scale < 1 ? Math.max(2, Math.round(media.displayHeight * scale)) : media.displayHeight;
			const ahead = framesAhead({ width, height, bytes: isPhoneLayout() ? PHONE_STREAM_BYTES : STREAM_BYTES });
			const stream: FrameStream = {
				key,
				sink: new VideoSampleSink(media.track),
				width,
				height,
				transparent: media.transparent,
				smooth: scale < 0.5,
				canvases: new Array(ahead + SPARE_CANVASES),
				nextCanvas: 0,
				ahead,
				iterator: null,
				generation: 0,
				current: null,
				queue: [],
				ended: false,
				failure: null,
				skip: null,
				shown: null,
				closed: false,
				lock: Promise.resolve(),
				filling: false,
				lastUsed: this.picture,
				chain: Promise.resolve(),
				requestId: 0,
			};
			this.streams.set(key, stream);
			this.evictStreams();
			return stream;
		})();
		this.streamInits.set(key, init);
		try {
			return await init;
		} finally {
			this.streamInits.delete(key);
		}
	}

	private evictStreams(): void {
		const most = isPhoneLayout() ? PHONE_MAX_STREAMS : MAX_STREAMS;
		if (this.streams.size <= most) return;
		// Six videos side by side need six decoders: what the picture shows stays open.
		const idle = [...this.streams.values()].filter((stream) => this.picture - stream.lastUsed > 1).sort((a, b) => a.lastUsed - b.lastUsed);
		for (const stream of idle.slice(0, this.streams.size - most)) {
			this.closeStream(stream);
		}
	}

	private closeStream(stream: FrameStream): void {
		stream.generation++;
		stream.closed = true;
		if (stream.iterator) {
			void stream.iterator.return().catch(() => {});
		}
		stream.iterator = null;
		stream.queue = [];
		// Canvases keep their pictures until they are collected, which takes a
		// while; without a size they hold nothing. The shown one may still be drawn.
		for (const canvas of stream.canvases) {
			if (canvas && canvas !== stream.current?.canvas) canvas.width = canvas.height = 0;
		}
		this.streams.delete(stream.key);
	}

	private closeStreams(): void {
		for (const stream of [...this.streams.values()]) this.closeStream(stream);
	}

	/** The pictures were on a graphics chip that is gone: they are read again. */
	forgetPictures(): void {
		this.closeStreams();
	}

	clearVideo({ mediaId }: { mediaId: string }): void {
		for (const stream of [...this.streams.values()]) {
			if (stream.key.startsWith(`${mediaId}|`)) {
				this.closeStream(stream);
			}
		}
		const input = this.inputs.get(mediaId);
		if (input) {
			void input.then((media) => media.input.dispose()).catch(() => {});
		}
		this.inputs.delete(mediaId);
	}

	clearAll(): void {
		const mediaIds = new Set([...this.streams.keys()].map((key) => key.split("|")[0]));
		for (const mediaId of this.inputs.keys()) mediaIds.add(mediaId);
		for (const mediaId of mediaIds) {
			this.clearVideo({ mediaId });
		}
	}

	getStats() {
		const streams = [...this.streams.values()];
		return {
			totalSinks: streams.length,
			activeSinks: streams.filter((s) => s.iterator).length,
			cachedFrames: streams.reduce((sum, s) => sum + s.queue.length + (s.current ? 1 : 0), 0),
			bytes: streams.reduce((sum, s) => sum + s.canvases.filter(Boolean).length * s.width * s.height * 4, 0),
		};
	}
}

function streamKeyOf({ mediaId, streamKey, maxSize }: { mediaId: string; streamKey?: string; maxSize?: number }): string {
	return `${mediaId}|${streamKey ?? "default"}|${maxSize ?? "full"}`;
}

/** The next frame, null at the end. Fails when the decoder has stalled. */
async function nextSample(iterator: AsyncGenerator<VideoSample, void, unknown>): Promise<VideoSample | null> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const reading = iterator.next();
	const stalled = new Promise<"stalled">((resolve) => {
		timer = setTimeout(() => resolve("stalled"), STALL_MS);
	});
	try {
		const result = await Promise.race([reading, stalled]);
		if (result === "stalled") {
			void reading.then(({ value }) => value?.close()).catch(() => {});
			throw new Error("The video decoder stopped answering");
		}
		return result.done || !result.value ? null : result.value;
	} finally {
		clearTimeout(timer);
	}
}

/**
 * The next canvas to draw into. Never one that waits its turn, is shown or was
 * shown just before: whoever uploads frames tells them apart by their canvas,
 * and a fast clip can pass over any number of frames.
 */
function freeCanvas(stream: FrameStream): { canvas: OffscreenCanvas; isNew: boolean } {
	const busy = new Set<OffscreenCanvas | null | undefined>([stream.current?.canvas, stream.shown, ...stream.queue.map((frame) => frame.canvas)]);
	const count = stream.canvases.length;
	for (let i = 0; i < count; i++) {
		const at = (stream.nextCanvas + i) % count;
		const canvas = stream.canvases[at];
		if (canvas && busy.has(canvas)) continue;
		stream.nextCanvas = (at + 1) % count;
		if (canvas) return { canvas, isNew: false };
		const made = new OffscreenCanvas(stream.width, stream.height);
		stream.canvases[at] = made;
		return { canvas: made, isNew: true };
	}
	return { canvas: new OffscreenCanvas(stream.width, stream.height), isNew: true };
}

/** Draws a decoded frame and lets the decoder have it back. */
function drawSample(stream: FrameStream, sample: VideoSample): DecodedFrame {
	const { canvas, isNew } = freeCanvas(stream);
	try {
		const context = canvas.getContext("2d", { alpha: stream.transparent });
		if (!context) throw new Error("Could not draw the video frame");
		if (isNew) context.imageSmoothingQuality = stream.smooth ? "medium" : "low";
		else if (stream.transparent) context.clearRect(0, 0, stream.width, stream.height);
		sample.drawWithFit(context, { fit: "fill" });
		return { canvas, timestamp: sample.timestamp, duration: sample.duration };
	} finally {
		sample.close();
	}
}

export const videoCache = new VideoCache();
onNewChip(() => videoCache.forgetPictures());
