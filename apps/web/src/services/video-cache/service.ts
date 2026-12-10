import { measureSpanAsync } from "@/diagnostics/render-perf";
import {
	Input,
	ALL_FORMATS,
	BlobSource,
	CanvasSink,
	type InputVideoTrack,
	type WrappedCanvas,
} from "mediabunny";

/**
 * Decoded-frame cache used by the preview and the exporter.
 *
 * Playback smoothness comes from three things here:
 *  - Each clip gets its own decoding stream (keyed by `streamKey`), so two
 *    clips that use the same file (split clips, transitions, the blurred
 *    background) never fight over one decoder and force constant seeks.
 *  - Every stream reads several frames ahead in the background, so a frame
 *    is usually ready before the renderer asks for it.
 *  - The preview can decode at a capped size (`maxSize`), which makes decoding,
 *    copying and uploading each frame much cheaper. Export uses full size.
 */

/** Frames buffered ahead of the one on screen. */
const READ_AHEAD = 10;
/** Canvas pool must exceed what we hold at once (current + queue + in flight). */
const POOL_SIZE = READ_AHEAD + 4;
/** Within this distance ahead we decode forward instead of seeking. */
const FORWARD_WINDOW_SECONDS = 2.5;
/** Streams beyond this count are closed, least recently used first. */
const MAX_STREAMS = 12;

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
	sink: CanvasSink;
	iterator: AsyncGenerator<WrappedCanvas, void, unknown> | null;
	/** Bumped on every seek, so stale reads from an old iterator are ignored. */
	generation: number;
	current: WrappedCanvas | null;
	queue: WrappedCanvas[];
	ended: boolean;
	/** Serialises every read from the iterator. */
	lock: Promise<void>;
	filling: boolean;
	lastUsed: number;
	/** Serialises getFrame calls for this stream. */
	chain: Promise<unknown>;
	/** Latest request id; older queued requests are answered from cache. */
	requestId: number;
}

function covers(frame: WrappedCanvas, time: number): boolean {
	return time >= frame.timestamp && time < frame.timestamp + frame.duration;
}

export class VideoCache {
	private inputs = new Map<string, Promise<MediaInput>>();
	private streams = new Map<string, FrameStream>();
	private streamInits = new Map<string, Promise<FrameStream>>();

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
	}): Promise<WrappedCanvas | null> {
		let stream: FrameStream;
		try {
			stream = await this.getStream({ mediaId, file, streamKey, maxSize });
		} catch {
			return null;
		}
		stream.lastUsed = performance.now();

		// Only the latest request per stream matters; earlier ones that are
		// still waiting just get whatever frame is current.
		const requestId = ++stream.requestId;
		const run = stream.chain.then(() => {
			const superseded = requestId !== stream.requestId;
			if (superseded && stream.current) {
				return stream.current;
			}
			return this.frameFor({ stream, time });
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
	}): Promise<{ frame: WrappedCanvas; next: WrappedCanvas | null } | null> {
		const frame = await this.getFrameAt(params);
		if (!frame) return null;
		const key = `${params.mediaId}|${params.streamKey ?? "default"}|${params.maxSize ?? "full"}`;
		const stream = this.streams.get(key);
		const next = stream?.queue.find((f) => f.timestamp > frame.timestamp + 1e-6) ?? null;
		return { frame, next };
	}

	private async frameFor({
		stream,
		time,
	}: {
		stream: FrameStream;
		time: number;
	}): Promise<WrappedCanvas | null> {
		try {
			if (stream.current && covers(stream.current, time)) {
				this.fill(stream);
				return stream.current;
			}

			const ahead =
				stream.iterator &&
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

			const frame = await measureSpanAsync({ name: "video.seek", fn: () => this.seek({ stream, time }) });
			this.fill(stream);
			return frame;
		} catch (error) {
			console.warn("Video frame read failed:", error);
			stream.iterator = null;
			return stream.current;
		}
	}

	/** Consume buffered / newly decoded frames until one covers `time`. */
	private async advanceTo({
		stream,
		time,
	}: {
		stream: FrameStream;
		time: number;
	}): Promise<WrappedCanvas | null> {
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
			if (stream.generation !== generation) return null;
			if (!got) return stream.current;
		}
	}

	private async seek({
		stream,
		time,
	}: {
		stream: FrameStream;
		time: number;
	}): Promise<WrappedCanvas | null> {
		stream.generation++;
		const generation = stream.generation;
		await stream.lock;
		if (stream.generation !== generation) return stream.current;

		if (stream.iterator) {
			void stream.iterator.return().catch(() => {});
		}
		stream.queue = [];
		stream.ended = false;
		stream.iterator = stream.sink.canvases(Math.max(0, time));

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
			if (!stream.iterator || stream.ended || stream.generation !== generation) {
				return false;
			}
			const iterator = stream.iterator;
			const { value, done } = await iterator.next();
			if (stream.generation !== generation || stream.iterator !== iterator) {
				return false;
			}
			if (done || !value) {
				stream.ended = true;
				return false;
			}
			stream.queue.push(value);
			return true;
		});
		stream.lock = read.then(
			() => {},
			() => {},
		);
		return read.catch(() => false);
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
					stream.queue.length < READ_AHEAD
				) {
					const got = await this.readOne(stream);
					if (!got) break;
				}
			} finally {
				stream.filling = false;
			}
		})();
	}

	private getInput({
		mediaId,
		file,
	}: {
		mediaId: string;
		file: File;
	}): Promise<MediaInput> {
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
		const key = `${mediaId}|${streamKey ?? "default"}|${maxSize ?? "full"}`;
		const existing = this.streams.get(key);
		if (existing) return existing;
		const pending = this.streamInits.get(key);
		if (pending) return pending;

		const init = (async () => {
			const media = await this.getInput({ mediaId, file });
			const longest = Math.max(media.displayWidth, media.displayHeight);
			const scale = maxSize && longest > maxSize ? maxSize / longest : 1;
			const sink = new CanvasSink(media.track, {
				poolSize: POOL_SIZE,
				fit: "fill",
				alpha: media.transparent,
				...(scale < 1 && {
					width: Math.max(2, Math.round(media.displayWidth * scale)),
					height: Math.max(2, Math.round(media.displayHeight * scale)),
				}),
			});
			const stream: FrameStream = {
				key,
				sink,
				iterator: null,
				generation: 0,
				current: null,
				queue: [],
				ended: false,
				lock: Promise.resolve(),
				filling: false,
				lastUsed: performance.now(),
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
		if (this.streams.size <= MAX_STREAMS) return;
		const sorted = [...this.streams.values()].sort((a, b) => a.lastUsed - b.lastUsed);
		for (const stream of sorted.slice(0, this.streams.size - MAX_STREAMS)) {
			this.closeStream(stream);
		}
	}

	private closeStream(stream: FrameStream): void {
		stream.generation++;
		if (stream.iterator) {
			void stream.iterator.return().catch(() => {});
		}
		stream.iterator = null;
		stream.queue = [];
		this.streams.delete(stream.key);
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
		const mediaIds = new Set(
			[...this.streams.keys()].map((key) => key.split("|")[0]),
		);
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
			cachedFrames: streams.reduce(
				(sum, s) => sum + s.queue.length + (s.current ? 1 : 0),
				0,
			),
		};
	}
}

export const videoCache = new VideoCache();
