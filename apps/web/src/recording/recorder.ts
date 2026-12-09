// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Records the screen (or a window), with optional microphone, computer sound
 * and a separate camera file, all started together so they line up.
 */
import { getDesktop, type CursorSample } from "@/desktop/bridge";

export interface RecordOptions {
	/** Desktop app: the screen or window to record (from capture.sources()). */
	source?: { id: string; kind: "screen" | "window"; displayId: string } | null;
	camera: boolean;
	microphone: boolean;
	systemAudio: boolean;
}

export interface RecordingResult {
	screen: File;
	camera: File | null;
	cursor: CursorSample[];
	seconds: number;
}

const VIDEO_TYPES = [
	"video/mp4;codecs=avc1.640028,mp4a.40.2",
	"video/mp4;codecs=avc1,opus",
	"video/mp4",
	"video/webm;codecs=vp9,opus",
	"video/webm;codecs=vp8,opus",
	"video/webm",
];

export function pickRecorderType(isSupported: (type: string) => boolean = (t) => MediaRecorder.isTypeSupported(t)): string {
	return VIDEO_TYPES.find((type) => isSupported(type)) ?? "";
}

function stamp(): string {
	const d = new Date();
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

class Track {
	private chunks: Blob[] = [];
	private done: Promise<void>;
	readonly recorder: MediaRecorder;

	constructor(stream: MediaStream, bitrate: number) {
		const mimeType = pickRecorderType();
		this.recorder = new MediaRecorder(stream, {
			...(mimeType && { mimeType }),
			videoBitsPerSecond: bitrate,
			audioBitsPerSecond: 192_000,
		});
		this.recorder.ondataavailable = (event) => {
			if (event.data.size > 0) this.chunks.push(event.data);
		};
		this.done = new Promise((resolve) => {
			this.recorder.onstop = () => resolve();
		});
	}

	start() {
		this.recorder.start(1000);
	}

	async finish(name: string): Promise<File> {
		if (this.recorder.state !== "inactive") this.recorder.stop();
		await this.done;
		const type = (this.recorder.mimeType || "video/webm").split(";")[0];
		const extension = type.includes("mp4") ? "mp4" : "webm";
		return new File(this.chunks, `${name}.${extension}`, { type });
	}
}

export class ScreenRecording {
	private screenTrack: Track;
	private cameraTrack: Track | null;
	private streams: MediaStream[];
	private audioContext: AudioContext | null;
	private startedAt = 0;
	private cursorFollowed: boolean;
	private stopping: Promise<RecordingResult> | null = null;
	/** Called when recording stops by itself (e.g. sharing ended from the system bar). */
	onEnded: (() => void) | null = null;

	private constructor(parts: {
		screen: Track;
		camera: Track | null;
		streams: MediaStream[];
		audioContext: AudioContext | null;
		cursorFollowed: boolean;
	}) {
		this.screenTrack = parts.screen;
		this.cameraTrack = parts.camera;
		this.streams = parts.streams;
		this.audioContext = parts.audioContext;
		this.cursorFollowed = parts.cursorFollowed;
	}

	/** The camera stream, for a live preview while recording. */
	get cameraStream(): MediaStream | null {
		return this.streams.find((s) => s.getVideoTracks().length > 0 && (s as { __camera?: boolean }).__camera) ?? null;
	}

	get elapsed(): number {
		return this.startedAt ? (performance.now() - this.startedAt) / 1000 : 0;
	}

	static async start(options: RecordOptions): Promise<ScreenRecording> {
		const desktop = getDesktop();
		const streams: MediaStream[] = [];
		const cleanup = () => streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
		try {
			if (desktop?.capture && options.source) {
				await desktop.capture.choose(options.source.id, options.systemAudio);
			}
			const display = await navigator.mediaDevices.getDisplayMedia({
				video: { frameRate: { ideal: 30, max: 60 } },
				audio: options.systemAudio,
			});
			streams.push(display);
			const mic = options.microphone
				? await navigator.mediaDevices.getUserMedia({
						audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
					})
				: null;
			if (mic) streams.push(mic);
			const camera = options.camera
				? await navigator.mediaDevices.getUserMedia({
						video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
						audio: false,
					})
				: null;
			if (camera) {
				(camera as { __camera?: boolean }).__camera = true;
				streams.push(camera);
			}

			// Computer sound and the microphone go into one audio track.
			const audioSources = [display, mic].filter((s): s is MediaStream => !!s && s.getAudioTracks().length > 0);
			let audioContext: AudioContext | null = null;
			let audioTracks: MediaStreamTrack[] = [];
			if (audioSources.length === 1) {
				audioTracks = audioSources[0].getAudioTracks();
			} else if (audioSources.length > 1) {
				audioContext = new AudioContext();
				const destination = audioContext.createMediaStreamDestination();
				for (const source of audioSources) audioContext.createMediaStreamSource(source).connect(destination);
				audioTracks = destination.stream.getAudioTracks();
			}
			const screenStream = new MediaStream([...display.getVideoTracks(), ...audioTracks]);
			const screen = new Track(screenStream, 10_000_000);
			const cameraTrack = camera ? new Track(camera, 4_000_000) : null;

			const cursorFollowed = !!(desktop?.capture && options.source?.kind === "screen");
			const recording = new ScreenRecording({ screen, camera: cameraTrack, streams, audioContext, cursorFollowed });
			display.getVideoTracks()[0]?.addEventListener("ended", () => recording.onEnded?.());

			screen.start();
			cameraTrack?.start();
			recording.startedAt = performance.now();
			if (cursorFollowed && options.source) await desktop?.capture?.cursorStart(options.source.displayId);
			return recording;
		} catch (error) {
			cleanup();
			throw error;
		}
	}

	stop(): Promise<RecordingResult> {
		if (this.stopping) return this.stopping;
		this.stopping = (async () => {
			const seconds = this.elapsed;
			const name = `Screen recording ${stamp()}`;
			const cursorResult = this.cursorFollowed ? await getDesktop()?.capture?.cursorStop() : null;
			const [screen, camera] = await Promise.all([
				this.screenTrack.finish(name),
				this.cameraTrack ? this.cameraTrack.finish(`Camera ${stamp()}`) : Promise.resolve(null),
			]);
			this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
			await this.audioContext?.close().catch(() => undefined);
			return { screen, camera, cursor: cursorResult?.samples ?? [], seconds };
		})();
		return this.stopping;
	}

	async cancel(): Promise<void> {
		await this.stop().catch(() => undefined);
	}
}
