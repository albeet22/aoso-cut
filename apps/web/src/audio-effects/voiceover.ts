// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Voiceover recording: records the microphone while the timeline plays and
 * returns the take as a WAV file (exact length, decodes everywhere).
 */

/** 16-bit PCM WAV for mono or stereo float channels. Exported for tests. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
	const numChannels = Math.max(1, channels.length);
	const length = channels[0]?.length ?? 0;
	const bytesPerSample = 2;
	const dataSize = length * numChannels * bytesPerSample;
	const buffer = new ArrayBuffer(44 + dataSize);
	const view = new DataView(buffer);
	const text = (offset: number, value: string) => {
		for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
	};
	text(0, "RIFF");
	view.setUint32(4, 36 + dataSize, true);
	text(8, "WAVE");
	text(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, numChannels, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
	view.setUint16(32, numChannels * bytesPerSample, true);
	view.setUint16(34, 16, true);
	text(36, "data");
	view.setUint32(40, dataSize, true);
	let offset = 44;
	for (let i = 0; i < length; i++) {
		for (let c = 0; c < numChannels; c++) {
			const sample = Math.max(-1, Math.min(1, channels[c][i] ?? 0));
			view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
			offset += 2;
		}
	}
	return new Blob([buffer], { type: "audio/wav" });
}

export interface VoiceoverSession {
	stop: () => Promise<{ file: File; seconds: number } | null>;
	cancel: () => void;
	/** Live input level 0..1 for a meter. */
	level: () => number;
}

/** Starts recording from the default microphone. */
export async function startVoiceover({ name }: { name: string }): Promise<VoiceoverSession> {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
	});
	const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find(
		(type) => MediaRecorder.isTypeSupported(type),
	);
	const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
	const chunks: Blob[] = [];
	recorder.ondataavailable = (event) => {
		if (event.data.size > 0) chunks.push(event.data);
	};

	const meterContext = new AudioContext();
	const analyser = meterContext.createAnalyser();
	analyser.fftSize = 1024;
	meterContext.createMediaStreamSource(stream).connect(analyser);
	const samples = new Float32Array(analyser.fftSize);

	const release = () => {
		for (const track of stream.getTracks()) track.stop();
		void meterContext.close().catch(() => {});
	};

	recorder.start(250);
	const startedAt = performance.now();

	return {
		level: () => {
			analyser.getFloatTimeDomainData(samples);
			let peak = 0;
			for (const value of samples) peak = Math.max(peak, Math.abs(value));
			return Math.min(1, peak * 1.4);
		},
		cancel: () => {
			if (recorder.state !== "inactive") recorder.stop();
			release();
		},
		stop: async () => {
			const seconds = (performance.now() - startedAt) / 1000;
			if (recorder.state !== "inactive") {
				await new Promise<void>((resolve) => {
					recorder.addEventListener("stop", () => resolve(), { once: true });
					recorder.stop();
				});
			}
			release();
			if (chunks.length === 0 || seconds < 0.3) return null;
			const recorded = new Blob(chunks, { type: recorder.mimeType });
			// Decode and store as WAV: an exact duration and no codec surprises.
			const context = new AudioContext();
			try {
				const decoded = await context.decodeAudioData(await recorded.arrayBuffer());
				const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, c) =>
					decoded.getChannelData(c),
				);
				const wav = encodeWav(channels, decoded.sampleRate);
				return {
					file: new File([wav], `${name}.wav`, { type: "audio/wav" }),
					seconds: decoded.duration,
				};
			} finally {
				void context.close().catch(() => {});
			}
		},
	};
}
