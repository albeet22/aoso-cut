// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import {
	ALL_FORMATS,
	AudioBufferSink,
	AudioBufferSource,
	BlobSource,
	BufferTarget,
	CanvasSink,
	Input,
	Mp4OutputFormat,
	Output,
	QUALITY_HIGH,
	VideoSample,
	VideoSampleSource,
	canEncodeAudio,
	type WrappedCanvas,
} from "mediabunny";

/** Memory allowed for one window of decoded frames. */
const WINDOW_BYTES = 600 * 1024 * 1024;
const MIN_WINDOW_FRAMES = 8;
const MAX_WINDOW_FRAMES = 90;

/**
 * Trims that show the same footage in the original file after a reversed clip
 * has been trimmed or split. Exported for tests.
 */
export function restoredTrims({
	reversedFrom,
	trimStart,
	trimEnd,
}: {
	reversedFrom: { trimStart: number; trimEnd: number };
	trimStart: number;
	trimEnd: number;
}): { trimStart: number; trimEnd: number } {
	return {
		trimStart: reversedFrom.trimStart + trimEnd,
		trimEnd: reversedFrom.trimEnd + trimStart,
	};
}

export class ReverseCancelledError extends Error {
	constructor() {
		super("Reverse cancelled");
		this.name = "ReverseCancelledError";
	}
}

/**
 * The part of `[ts, ts + duration)` that lies inside `[start, end)`, mirrored so
 * that `end` maps to 0. Exported for tests.
 */
export function mirrorSpan({
	timestamp,
	duration,
	start,
	end,
}: {
	timestamp: number;
	duration: number;
	start: number;
	end: number;
}): { timestamp: number; duration: number } | null {
	const visibleStart = Math.max(timestamp, start);
	const visibleEnd = Math.min(timestamp + duration, end);
	if (visibleEnd - visibleStart <= 1e-6) return null;
	return { timestamp: end - visibleEnd, duration: visibleEnd - visibleStart };
}

/** Window boundaries from the end of the span back to its start. */
export function reverseWindows({
	start,
	end,
	windowSeconds,
}: {
	start: number;
	end: number;
	windowSeconds: number;
}): Array<{ start: number; end: number }> {
	const windows: Array<{ start: number; end: number }> = [];
	const step = Math.max(windowSeconds, 1e-3);
	let windowEnd = end;
	while (windowEnd - start > 1e-6) {
		const windowStart = Math.max(start, windowEnd - step);
		windows.push({ start: windowStart, end: windowEnd });
		windowEnd = windowStart;
	}
	return windows;
}

/** Reverse every channel of a list of audio chunks into one set of channels. */
export function reverseChannels({
	chunks,
	start,
	end,
	sampleRate,
	channels,
}: {
	chunks: Array<{ timestamp: number; data: Float32Array[] }>;
	start: number;
	end: number;
	sampleRate: number;
	channels: number;
}): Float32Array<ArrayBuffer>[] {
	const length = Math.max(1, Math.round((end - start) * sampleRate));
	const out = Array.from({ length: channels }, () => new Float32Array(length));
	for (const chunk of chunks) {
		const offset = Math.round((chunk.timestamp - start) * sampleRate);
		for (let c = 0; c < channels; c++) {
			const src = chunk.data[Math.min(c, chunk.data.length - 1)];
			const dst = out[c];
			for (let i = 0; i < src.length; i++) {
				const pos = offset + i;
				if (pos < 0 || pos >= length) continue;
				dst[length - 1 - pos] = src[i];
			}
		}
	}
	return out;
}

/**
 * Builds a new video file that plays `[start, end)` (seconds) of `file`
 * backwards, picture and sound. Frames are decoded in short windows from the
 * end towards the start, so memory stays bounded however long the clip is.
 */
export async function reverseVideo({
	file,
	start,
	end,
	onProgress,
	signal,
}: {
	file: File;
	start: number;
	end: number;
	onProgress?: (progress: number) => void;
	signal?: AbortSignal;
}): Promise<File> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const videoTrack = await input.getPrimaryVideoTrack();
		if (!videoTrack) throw new Error("This clip has no video");
		if (!(await videoTrack.canDecode())) {
			throw new Error("This video's format can't be decoded here");
		}
		const audioTrack = await input.getPrimaryAudioTrack();
		const canUseAudio = audioTrack ? await audioTrack.canDecode() : false;

		const stats = await videoTrack.computePacketStats(120);
		const fps = stats.averagePacketRate > 0 ? stats.averagePacketRate : 30;
		const width = videoTrack.displayWidth;
		const height = videoTrack.displayHeight;
		const frameBytes = Math.max(1, width * height * 4);
		const windowFrames = Math.min(
			MAX_WINDOW_FRAMES,
			Math.max(MIN_WINDOW_FRAMES, Math.floor(WINDOW_BYTES / frameBytes)),
		);

		const output = new Output({
			format: new Mp4OutputFormat({ fastStart: "in-memory" }),
			target: new BufferTarget(),
		});
		const videoSource = new VideoSampleSource({
			codec: "avc",
			bitrate: QUALITY_HIGH,
			keyFrameInterval: 1,
		});
		output.addVideoTrack(videoSource, { frameRate: fps });

		let audioSource: AudioBufferSource | null = null;
		if (audioTrack && canUseAudio) {
			const codec = (await canEncodeAudio("aac")) ? "aac" : "opus";
			audioSource = new AudioBufferSource({ codec, bitrate: QUALITY_HIGH });
			output.addAudioTrack(audioSource);
		}

		await output.start();

		const checkCancelled = async () => {
			if (signal?.aborted) {
				await output.cancel().catch(() => {});
				throw new ReverseCancelledError();
			}
		};

		// Picture: newest window first, each window's frames played backwards.
		const sink = new CanvasSink(videoTrack, { poolSize: 0 });
		const windows = reverseWindows({ start, end, windowSeconds: windowFrames / fps });
		const total = end - start;
		for (const window of windows) {
			await checkCancelled();
			const frames: WrappedCanvas[] = [];
			for await (const frame of sink.canvases(window.start, window.end)) {
				// A frame that began before this window belongs to the previous
				// one, except for the very first frame of the whole span.
				const startsInside = frame.timestamp >= window.start - 1e-6;
				const coversSpanStart = window.start <= start + 1e-6;
				if (startsInside || coversSpanStart) frames.push(frame);
			}
			for (let i = frames.length - 1; i >= 0; i--) {
				const frame = frames[i];
				const mirrored = mirrorSpan({
					timestamp: frame.timestamp,
					duration: frame.duration,
					start,
					end,
				});
				if (!mirrored) continue;
				const sample = new VideoSample(frame.canvas, mirrored);
				try {
					await videoSource.add(sample);
				} finally {
					sample.close();
				}
			}
			onProgress?.(Math.min(0.95, ((end - window.start) / total) * 0.95));
		}
		videoSource.close();

		// Sound: read the span once and flip every channel.
		if (audioTrack && audioSource) {
			await checkCancelled();
			const audioSink = new AudioBufferSink(audioTrack);
			const chunks: Array<{ timestamp: number; data: Float32Array[] }> = [];
			let sampleRate = 48000;
			let channels = 2;
			for await (const { buffer, timestamp } of audioSink.buffers(start, end)) {
				sampleRate = buffer.sampleRate;
				channels = Math.min(2, buffer.numberOfChannels);
				const data: Float32Array[] = [];
				for (let c = 0; c < buffer.numberOfChannels; c++) {
					data.push(buffer.getChannelData(c).slice());
				}
				chunks.push({ timestamp, data });
			}
			if (chunks.length > 0) {
				const reversed = reverseChannels({ chunks, start, end, sampleRate, channels });
				const audioBuffer = new AudioBuffer({
					length: reversed[0].length,
					numberOfChannels: channels,
					sampleRate,
				});
				reversed.forEach((data, c) => audioBuffer.copyToChannel(data as Float32Array<ArrayBuffer>, c));
				await audioSource.add(audioBuffer);
			}
			audioSource.close();
		}

		await checkCancelled();
		await output.finalize();
		onProgress?.(1);

		const buffer = output.target.buffer;
		if (!buffer) throw new Error("Could not build the reversed video");
		const base = file.name.replace(/\.[^.]+$/, "");
		return new File([buffer], `${base} (reversed).mp4`, { type: "video/mp4" });
	} finally {
		input.dispose();
	}
}
