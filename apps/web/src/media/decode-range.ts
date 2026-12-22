// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Decodes just the part of a file's sound that is needed, laid out by its
 * timestamps. A ten-second clip from an hour-long video costs ten seconds of
 * memory, and sound that starts a little after the picture (phone videos,
 * screen recordings) stays in sync.
 */
import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from "mediabunny";

const MAX_CHANNELS = 2;
/** Chunks this close to the end of the last one continue it (timestamps are rounded). */
const JOIN_SECONDS = 0.005;

/** Where a chunk goes, in samples, given its timestamp and where the last one ended. */
export function chunkPosition({
	timestamp,
	from,
	rate,
	cursor,
}: {
	timestamp: number;
	from: number;
	rate: number;
	/** End of the previous chunk, null for the first. */
	cursor: number | null;
}): number {
	const at = Math.round((timestamp - from) * rate);
	return cursor !== null && Math.abs(at - cursor) <= JOIN_SECONDS * rate ? cursor : at;
}

/** Copies `chunk` to `at` in `target`, dropping what falls outside. */
export function copyChunk(target: Float32Array, chunk: Float32Array, at: number): void {
	const skip = Math.max(0, -at);
	const room = target.length - Math.max(0, at);
	const count = Math.min(chunk.length - skip, room);
	if (count <= 0) return;
	target.set(chunk.subarray(skip, skip + count), Math.max(0, at));
}

/**
 * The file's sound from `from` to `to` seconds as one buffer (its first
 * sample is exactly `from`), at `sampleRate`. Null when there is no sound.
 */
export async function decodeAudioRange({
	file,
	from = 0,
	to = Number.POSITIVE_INFINITY,
	sampleRate,
	signal,
}: {
	file: Blob;
	from?: number;
	to?: number;
	sampleRate: number;
	signal?: AbortSignal;
}): Promise<AudioBuffer | null> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const track = await input.getPrimaryAudioTrack();
		if (!track) return null;
		const end = Math.min(to, await track.computeDuration());
		if (!(end > from)) return null;

		let channels: Float32Array<ArrayBuffer>[] | null = null;
		let nativeRate = 0;
		let cursor: number | null = null;
		for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(from, end)) {
			if (signal?.aborted) return null;
			if (!channels) {
				nativeRate = buffer.sampleRate;
				const length = Math.max(1, Math.ceil((end - from) * nativeRate));
				channels = Array.from(
					{ length: Math.min(MAX_CHANNELS, buffer.numberOfChannels) },
					() => new Float32Array(length),
				);
			}
			const at = chunkPosition({ timestamp, from, rate: nativeRate, cursor });
			for (const [index, channel] of channels.entries()) {
				copyChunk(channel, buffer.getChannelData(Math.min(index, buffer.numberOfChannels - 1)), at);
			}
			cursor = at + buffer.length;
		}
		if (!channels) return null;

		const native = new AudioBuffer({
			length: channels[0].length,
			numberOfChannels: channels.length,
			sampleRate: nativeRate,
		});
		for (const [index, channel] of channels.entries()) native.copyToChannel(channel, index);
		channels = null;
		if (nativeRate === sampleRate) return native;

		// The browser's own resampler: better than stepping through the samples.
		const offline = new OfflineAudioContext(
			native.numberOfChannels,
			Math.max(1, Math.ceil(native.duration * sampleRate)),
			sampleRate,
		);
		const source = offline.createBufferSource();
		source.buffer = native;
		source.connect(offline.destination);
		source.start(0);
		return await offline.startRendering();
	} finally {
		input.dispose();
	}
}
