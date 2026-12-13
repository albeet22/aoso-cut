// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Moving GIFs: turned into a short transparent video on import, so they play
 * on the timeline instead of showing only their first frame. Still GIFs, and
 * browsers without the needed decoders, keep the GIF as a picture.
 */
import { BufferTarget, Output, VideoSample, VideoSampleSource, WebMOutputFormat, canEncodeVideo } from "mediabunny";

type DecoderCtor = new (init: { data: ArrayBuffer; type: string }) => {
	tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
	completed: Promise<void>;
	decode: (options: { frameIndex: number }) => Promise<{ image: VideoFrame }>;
	close: () => void;
};

const MAX_FRAMES = 900;
const MIN_SECONDS = 3;

export function isGif(file: File): boolean {
	return file.type === "image/gif" || /\.gif$/i.test(file.name);
}

/** Returns a WebM video of the GIF (looped to at least 3 s), or null to keep the picture. */
export async function gifToVideo(file: File): Promise<File | null> {
	const Decoder = (globalThis as { ImageDecoder?: DecoderCtor }).ImageDecoder;
	if (!Decoder || typeof VideoEncoder === "undefined") return null;
	const decoder = new Decoder({ data: await file.arrayBuffer(), type: "image/gif" });
	try {
		await decoder.tracks.ready;
		await decoder.completed.catch(() => {});
		const count = Math.min(MAX_FRAMES, decoder.tracks.selectedTrack?.frameCount ?? 1);
		if (count < 2) return null;

		// First pass: only the frame lengths (pictures are closed at once).
		const lengths: number[] = [];
		let width = 0;
		let height = 0;
		for (let i = 0; i < count; i++) {
			const { image } = await decoder.decode({ frameIndex: i });
			// GIFs say 0 or 10 ms when they mean "as fast as allowed": browsers use 100 ms.
			const ms = (image.duration ?? 100_000) / 1000;
			lengths.push(ms <= 10 ? 0.1 : ms / 1000);
			width = Math.max(width, image.displayWidth);
			height = Math.max(height, image.displayHeight);
			image.close();
		}
		width += width % 2;
		height += height % 2;
		const loopSeconds = lengths.reduce((sum, s) => sum + s, 0);
		const loops = Math.max(1, Math.ceil(MIN_SECONDS / Math.max(0.05, loopSeconds)));

		const codec = (await canEncodeVideo("vp9", { width, height })) ? "vp9" : (await canEncodeVideo("vp8", { width, height })) ? "vp8" : null;
		if (!codec) return null;
		const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
		const source = new VideoSampleSource({ codec, bitrate: 2_000_000, alpha: "keep", keyFrameInterval: 1 });
		output.addVideoTrack(source, { frameRate: Math.min(60, Math.round(count / loopSeconds) || 10) });
		await output.start();

		// Second pass: each frame is decoded, encoded and let go, so even a big
		// GIF needs memory for one picture at a time.
		const canvas = new OffscreenCanvas(width, height);
		const context = canvas.getContext("2d");
		if (!context) return null;
		let time = 0;
		for (let loop = 0; loop < loops; loop++) {
			for (let i = 0; i < count; i++) {
				const { image } = await decoder.decode({ frameIndex: i });
				context.clearRect(0, 0, width, height);
				context.drawImage(image, 0, 0);
				image.close();
				const sample = new VideoSample(canvas, { timestamp: time, duration: lengths[i] });
				try {
					await source.add(sample);
				} finally {
					sample.close();
				}
				time += lengths[i];
			}
		}
		source.close();
		await output.finalize();
		const buffer = (output.target as BufferTarget).buffer;
		if (!buffer) return null;
		return new File([buffer], file.name.replace(/\.gif$/i, "") + ".webm", { type: "video/webm" });
	} catch (error) {
		console.warn("GIF kept as a picture:", error);
		return null;
	} finally {
		decoder.close();
	}
}
