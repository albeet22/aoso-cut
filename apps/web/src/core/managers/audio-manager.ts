import { LoudnessMeter } from "@/mixer/loudness";
import { elementPan } from "@/timeline/track-mix";
import type { EditorCore } from "@/core";
import { TICKS_PER_SECOND } from "@/wasm";
import { clampRetimeRate, shouldMaintainPitch } from "@/retime/rate";
import type { AudioClipSource } from "@/media/audio";
import { createAudioContext, collectAudioClips } from "@/media/audio";
import { hasSpeedCurve } from "@/retime/resolve";
import { applyEq, eqKey, hasEq } from "@/audio-effects/smart-audio";
import {
	applyVoiceEffect,
	hasVoiceEffect,
	voiceEffectKey,
} from "@/audio-effects/voice-effects";
import {
	buildAudioGainAutomation,
	hasAnimatedVolume,
	resolveEffectiveAudioGain,
} from "@/timeline/audio-state";
import { decodeAudioRange } from "@/media/decode-range";
import { createAudioMasteringChain } from "@/media/audio-mastering";
import {
	getClipTimeAtSourceTime,
	getSourceTimeAtClipTime,
	renderRetimedBuffer,
} from "@/retime";
import {
	ALL_FORMATS,
	AudioBufferSink,
	BlobSource,
	Input,
	type WrappedAudioBuffer,
} from "mediabunny";

/** Timeline changes while playing are heard this much later, together. */
const RESTART_DELAY_MS = 120;
/** Bluetooth headphones report up to about this much. */
const MAX_OUTPUT_LATENCY_SECONDS = 0.3;

export class AudioManager {
	private audioContext: AudioContext | null = null;
	private masterGain: GainNode | null = null;
	/** Level meters per track (for the mixer), in the path to the master. */
	private trackMeters = new Map<string, AnalyserNode>();
	private trackOfElement = new Map<string, string>();
	private meterBuffer: Float32Array<ArrayBuffer> | null = null;
	private playbackStartTime = 0;
	private playbackStartContextTime = 0;
	private scheduleTimer: number | null = null;
	private lookaheadSeconds = 2;
	private scheduleIntervalMs = 500;
	private clips: AudioClipSource[] = [];
	private sinks = new Map<string, AudioBufferSink>();
	private inputs = new Map<string, Input>();
	private activeClipIds = new Set<string>();
	private clipIterators = new Map<
		string,
		AsyncGenerator<WrappedAudioBuffer, void, unknown>
	>();
	private queuedSources = new Set<AudioBufferSourceNode>();
	private preparedClipBuffers = new Map<string, Promise<AudioBuffer | null>>();
	/** The files the open decoders belong to. */
	private mediaFiles = new Map<string, File>();
	private restartTimer: ReturnType<typeof setTimeout> | null = null;
	private playbackSessionId = 0;
	private lastIsPlaying = false;
	private lastVolume = 1;
	private playbackLatencyCompensationSeconds = 0;
	private unsubscribers: Array<() => void> = [];

	constructor(private editor: EditorCore) {
		this.lastVolume = this.editor.playback.getVolume();

		this.unsubscribers.push(
			this.editor.playback.subscribe(this.handlePlaybackChange),
			this.editor.timeline.subscribe(this.handleTimelineChange),
			this.editor.media.subscribe(this.handleMediaChange),
			this.editor.playback.onSeek(this.handleSeek),
		);
	}

	dispose(): void {
		this.stopPlayback();
		for (const unsub of this.unsubscribers) {
			unsub();
		}
		this.unsubscribers = [];
		this.disposeSinks();
		this.preparedClipBuffers.clear();
		if (this.audioContext) {
			void this.audioContext.close();
			this.audioContext = null;
			this.masterGain = null;
		}
	}

	private handlePlaybackChange = (): void => {
		const isPlaying = this.editor.playback.getIsPlaying();
		const volume = this.editor.playback.getVolume();

		if (volume !== this.lastVolume) {
			this.lastVolume = volume;
			this.updateGain();
		}

		if (isPlaying !== this.lastIsPlaying) {
			this.lastIsPlaying = isPlaying;
			if (isPlaying) {
				void this.startPlayback({
					time: this.editor.playback.getCurrentTime() / TICKS_PER_SECOND,
				});
			} else {
				this.stopPlayback();
			}
		}
	};

	private handleSeek = (time: number): void => {
		if (this.editor.playback.getIsScrubbing()) {
			this.stopPlayback();
			return;
		}

		if (this.editor.playback.getIsPlaying()) {
			void this.startPlayback({ time: time / TICKS_PER_SECOND });
			return;
		}

		this.stopPlayback();
	};

	private handleTimelineChange = (): void => {
		if (!this.editor.playback.getIsPlaying() || this.restartTimer) return;
		// Dragging a slider changes the timeline many times a second: pick the
		// changes up together instead of starting the sound over for each.
		this.restartTimer = setTimeout(() => {
			this.restartTimer = null;
			if (!this.editor.playback.getIsPlaying()) return;
			void this.startPlayback({ time: this.editor.playback.getPlayingSeconds() });
		}, RESTART_DELAY_MS);
	};

	/** Decoders are kept while editing; only files that are gone lose theirs. */
	private handleMediaChange = (): void => {
		const assets = this.editor.media.getAssets();
		const files = new Map(assets.map((asset) => [asset.id, asset.file]));
		const gone = [...this.mediaFiles].filter(([id, file]) => files.get(id) !== file);
		const isSame = gone.length === 0 && files.size === this.mediaFiles.size;
		this.mediaFiles = files;
		if (isSame) return;
		if (gone.length > 0) {
			this.disposeSinks();
			this.preparedClipBuffers.clear();
		}
		this.handleTimelineChange();
	};

	private ensureAudioContext(): AudioContext | null {
		if (this.audioContext) return this.audioContext;
		if (typeof window === "undefined") return null;

		this.audioContext = createAudioContext();
		// Everything passes through `tap` on its way out, so loudness can be measured.
		const tap = this.audioContext.createGain();
		tap.connect(this.audioContext.destination);
		this.attachLoudnessTap(this.audioContext, tap);
		const { input } = createAudioMasteringChain({
			audioContext: this.audioContext,
			destination: tap,
		});
		this.masterGain = input;
		this.masterGain.gain.value = this.lastVolume;
		return this.audioContext;
	}

	private loudnessAnalysers: AnalyserNode[] = [];
	private loudnessBuffer: Float32Array<ArrayBuffer> | null = null;
	readonly loudness = new LoudnessMeter();

	/** K-weighting (high shelf + low cut) then one analyser per channel. */
	private attachLoudnessTap(context: AudioContext, tap: GainNode): void {
		try {
			const shelf = context.createBiquadFilter();
			shelf.type = "highshelf";
			shelf.frequency.value = 1681.97;
			shelf.gain.value = 4;
			const lowCut = context.createBiquadFilter();
			lowCut.type = "highpass";
			lowCut.frequency.value = 38.13;
			lowCut.Q.value = 0.5;
			const split = context.createChannelSplitter(2);
			tap.connect(shelf);
			shelf.connect(lowCut);
			lowCut.connect(split);
			this.loudnessAnalysers = [0, 1].map((channel) => {
				const analyser = context.createAnalyser();
				analyser.fftSize = 2048;
				analyser.smoothingTimeConstant = 0;
				split.connect(analyser, channel);
				return analyser;
			});
		} catch {
			this.loudnessAnalysers = [];
		}
	}

	/** Takes a loudness reading of what is playing now (call it every frame while showing a meter). */
	sampleLoudness(): void {
		if (!this.editor.playback.getIsPlaying() || this.loudnessAnalysers.length === 0 || !this.audioContext) return;
		let power = 0;
		for (const analyser of this.loudnessAnalysers) {
			if (!this.loudnessBuffer || this.loudnessBuffer.length !== analyser.fftSize) {
				this.loudnessBuffer = new Float32Array(analyser.fftSize);
			}
			analyser.getFloatTimeDomainData(this.loudnessBuffer);
			let sum = 0;
			for (let i = 0; i < this.loudnessBuffer.length; i++) sum += this.loudnessBuffer[i] * this.loudnessBuffer[i];
			power += sum / this.loudnessBuffer.length;
		}
		this.loudness.push(this.audioContext.currentTime, power);
	}

	/** Audio-clock seconds, for reading the loudness meter. */
	getAudioClock(): number {
		return this.audioContext?.currentTime ?? 0;
	}

	/** Sends the clip's sound to its track meter, through a panner when it is panned. */
	private routeClip(clipGain: GainNode, clip: AudioClipSource, audioContext: AudioContext): void {
		const target = this.meterFor(clip) ?? this.masterGain ?? audioContext.destination;
		const pan = elementPan(clip.timelineElement as { pan?: number; mixPan?: number });
		if (Math.abs(pan) < 0.001) {
			clipGain.connect(target);
			return;
		}
		const panner = audioContext.createStereoPanner();
		panner.pan.value = pan;
		clipGain.connect(panner);
		panner.connect(target);
	}

	private meterFor(clip: AudioClipSource): AnalyserNode | null {
		const context = this.audioContext;
		const trackId = this.trackOfElement.get(clip.timelineElement.id);
		if (!context || !trackId || !this.masterGain) return null;
		let meter = this.trackMeters.get(trackId);
		if (!meter) {
			meter = context.createAnalyser();
			meter.fftSize = 1024;
			meter.smoothingTimeConstant = 0;
			meter.connect(this.masterGain);
			this.trackMeters.set(trackId, meter);
		}
		return meter;
	}

	/** Current peak level (0..1) per track id while playing; empty when stopped. */
	getTrackLevels(): Map<string, number> {
		const levels = new Map<string, number>();
		if (!this.editor.playback.getIsPlaying()) return levels;
		for (const [trackId, meter] of this.trackMeters) {
			if (!this.meterBuffer || this.meterBuffer.length !== meter.fftSize) this.meterBuffer = new Float32Array(meter.fftSize);
			meter.getFloatTimeDomainData(this.meterBuffer);
			let peak = 0;
			for (let i = 0; i < this.meterBuffer.length; i++) peak = Math.max(peak, Math.abs(this.meterBuffer[i]));
			levels.set(trackId, peak);
		}
		return levels;
	}

	private updateGain(): void {
		if (!this.masterGain) return;
		this.masterGain.gain.value = this.lastVolume;
	}

	private getPlaybackTime(): number {
		if (!this.audioContext) return this.playbackStartTime;
		const elapsed =
			this.audioContext.currentTime - this.playbackStartContextTime;
		return this.playbackStartTime + elapsed;
	}

	private async startPlayback({ time }: { time: number }): Promise<void> {
		const audioContext = this.ensureAudioContext();
		if (!audioContext) return;

		this.stopPlayback();
		this.playbackSessionId++;
		const sessionId = this.playbackSessionId;
		this.playbackLatencyCompensationSeconds = 0;

		const tracks = this.editor.scenes.getActiveSceneOrNull()?.tracks;
		if (!tracks) return;
		const mediaAssets = this.editor.media.getAssets();
		const duration = this.editor.timeline.getTotalDuration();

		if (duration <= 0) return;

		if (audioContext.state === "suspended") {
			await audioContext.resume();
			if (sessionId !== this.playbackSessionId) return;
		}

		this.trackOfElement = new Map(
			[tracks.main, ...tracks.overlay, ...tracks.audio].flatMap((track) =>
				(track.elements as Array<{ id: string }>).map((element) => [element.id, track.id] as [string, string]),
			),
		);
		const clips = await collectAudioClips({ tracks, mediaAssets });
		// Stopped, or started again, while the clips were being collected.
		if (sessionId !== this.playbackSessionId || !this.editor.playback.getIsPlaying()) return;
		this.clips = clips;
		this.prunePreparedBuffers();

		// The picture has moved on since Play was pressed: join it where it is,
		// and allow for the time sound takes to reach the ears (Bluetooth).
		const latency = Math.min(MAX_OUTPUT_LATENCY_SECONDS, audioContext.outputLatency || 0);
		this.playbackStartTime = Math.max(time, this.editor.playback.getPlayingSeconds()) + latency;
		this.playbackStartContextTime = audioContext.currentTime;

		this.scheduleUpcomingClips();

		if (typeof window !== "undefined") {
			this.scheduleTimer = window.setInterval(() => {
				this.scheduleUpcomingClips();
			}, this.scheduleIntervalMs);
		}
	}

	private scheduleUpcomingClips(): void {
		if (!this.editor.playback.getIsPlaying()) return;

		const currentTime = this.getPlaybackTime();
		const windowEnd = currentTime + this.lookaheadSeconds;

		for (const clip of this.clips) {
			if (clip.muted) continue;
			if (this.activeClipIds.has(clip.id)) continue;

			const clipEnd = clip.startTime + clip.duration;
			if (clipEnd <= currentTime) continue;
			if (clip.startTime > windowEnd) continue;

			this.activeClipIds.add(clip.id);
			if (this.shouldUsePreparedClipBuffer({ clip })) {
				this.schedulePreparedClip({
					clip,
					startTime: currentTime,
					sessionId: this.playbackSessionId,
				}).catch((error) => console.warn("Couldn't play a clip's sound:", error));
			} else {
				this.playClip({
					clip,
					startTime: currentTime,
					sessionId: this.playbackSessionId,
				});
			}
		}
	}

	private stopPlayback(): void {
		if (this.restartTimer) {
			clearTimeout(this.restartTimer);
			this.restartTimer = null;
		}
		if (this.scheduleTimer && typeof window !== "undefined") {
			window.clearInterval(this.scheduleTimer);
		}
		this.scheduleTimer = null;

		for (const iterator of this.clipIterators.values()) {
			void iterator.return();
		}
		this.clipIterators.clear();
		this.activeClipIds.clear();

		for (const source of this.queuedSources) {
			try {
				source.stop();
			} catch {}
			source.disconnect();
		}
		this.queuedSources.clear();
	}

	private playClip(args: { clip: AudioClipSource; startTime: number; sessionId: number }): void {
		this.runClipIterator(args).catch((error) => {
			// Its file was closed (deleted, or another project opened) while playing.
			if (args.sessionId === this.playbackSessionId) console.warn("Couldn't play a clip's sound:", error);
		});
	}

	private async runClipIterator({
		clip,
		startTime,
		sessionId,
	}: {
		clip: AudioClipSource;
		startTime: number;
		sessionId: number;
	}): Promise<void> {
		const audioContext = this.ensureAudioContext();
		if (!audioContext) return;

		const sink = await this.getAudioSink({ clip });
		if (!sink || !this.editor.playback.getIsPlaying()) return;
		if (sessionId !== this.playbackSessionId) return;

		const clipStart = clip.startTime;
		const clipEnd = clip.startTime + clip.duration;
		const playbackTimeAfterSinkReady = this.getPlaybackTime();
		const iteratorStartTime = Math.max(
			startTime,
			clipStart,
			playbackTimeAfterSinkReady,
		);
		if (iteratorStartTime >= clipEnd) {
			return;
		}
		const sourceStartTime =
			clip.trimStart +
			getSourceTimeAtClipTime({
				clipTime: iteratorStartTime - clip.startTime,
				retime: clip.retime,
				unit: "seconds",
			});

		const iterator = sink.buffers(sourceStartTime);
		this.clipIterators.set(clip.id, iterator);
		let consecutiveDroppedBufferCount = 0;
		const isVolumeAnimated = hasAnimatedVolume({ element: clip.timelineElement });

		for await (const { buffer, timestamp } of iterator) {
			if (!this.editor.playback.getIsPlaying()) return;
			if (sessionId !== this.playbackSessionId) return;

			const timelineTime =
				clip.startTime +
				getClipTimeAtSourceTime({
					sourceTime: timestamp - clip.trimStart,
					retime: clip.retime,
					unit: "seconds",
				});
			if (timelineTime >= clipEnd) break;

			// The part of this buffer inside the clip: the first one usually begins
			// before the cut and the last one ends after it.
			const rate = clip.retime ? clampRetimeRate({ rate: clip.retime.rate }) : 1;
			const from = Math.max(timelineTime, iteratorStartTime);
			const to = Math.min(timelineTime + buffer.duration / rate, clipEnd);
			if (to <= from) continue;

			const startTimestamp =
				this.playbackStartContextTime +
				this.playbackLatencyCompensationSeconds +
				(from - this.playbackStartTime);
			const late = Math.max(0, audioContext.currentTime - startTimestamp);
			if (late >= to - from) {
				consecutiveDroppedBufferCount += 1;
				if (consecutiveDroppedBufferCount >= 5) {
					const nextCompensationSeconds = Math.max(
						this.playbackLatencyCompensationSeconds,
						Math.min(0.25, late + 0.01),
					);
					if (
						nextCompensationSeconds >
						this.playbackLatencyCompensationSeconds + 0.001
					) {
						this.playbackLatencyCompensationSeconds = nextCompensationSeconds;
					}
					const resyncStartTime = this.getPlaybackTime();
					this.clipIterators.delete(clip.id);
					this.playClip({ clip, startTime: resyncStartTime, sessionId });
					return;
				}
				continue;
			}
			consecutiveDroppedBufferCount = 0;

			const node = audioContext.createBufferSource();
			node.buffer = buffer;
			node.playbackRate.value = rate;
			const clipGain = audioContext.createGain();
			node.connect(clipGain);
			this.routeClip(clipGain, clip, audioContext);

			const when = startTimestamp + late;
			const offset = (from + late - timelineTime) * rate;
			if (isVolumeAnimated) {
				// Fades, ducking and volume keyframes: a straight line across each
				// short buffer, so nothing has to be decoded ahead.
				const gainAt = (time: number) =>
					resolveEffectiveAudioGain({ element: clip.timelineElement, localTime: time - clipStart });
				clipGain.gain.setValueAtTime(gainAt(from + late), when);
				clipGain.gain.linearRampToValueAtTime(gainAt(to), when + (to - from - late));
			} else {
				clipGain.gain.value = clip.volume;
			}
			if (to < timelineTime + buffer.duration / rate) node.start(when, offset, (to - from - late) * rate);
			else node.start(when, offset);

			this.queuedSources.add(node);
			node.addEventListener("ended", () => {
				node.disconnect();
				clipGain.disconnect();
				this.queuedSources.delete(node);
			});

			const aheadTime = timelineTime - this.getPlaybackTime();
			if (aheadTime >= 1) {
				await this.waitUntilCaughtUp({ timelineTime, targetAhead: 1 });
				if (sessionId !== this.playbackSessionId) return;
			}
		}

		this.clipIterators.delete(clip.id);
		// don't remove from activeClipIds - prevents scheduler from restarting this clip
		// the set is cleared on stopPlayback anyway
	}

	private async schedulePreparedClip({
		clip,
		startTime,
		sessionId,
	}: {
		clip: AudioClipSource;
		startTime: number;
		sessionId: number;
	}): Promise<void> {
		const audioContext = this.ensureAudioContext();
		if (!audioContext) return;

		const buffer = await this.getPreparedClipBuffer({ clip });
		if (!buffer || !this.editor.playback.getIsPlaying()) return;
		if (sessionId !== this.playbackSessionId) return;

		const clipStart = clip.startTime;
		const clipEnd = clip.startTime + clip.duration;
		const playbackTimeAfterReady = this.getPlaybackTime();
		const effectiveStartTime = Math.max(
			startTime,
			clipStart,
			playbackTimeAfterReady,
		);
		if (effectiveStartTime >= clipEnd) {
			return;
		}

		const node = audioContext.createBufferSource();
		node.buffer = buffer;
		const clipGain = audioContext.createGain();
		node.connect(clipGain);
		this.routeClip(clipGain, clip, audioContext);

		const startTimestamp =
			this.playbackStartContextTime +
			this.playbackLatencyCompensationSeconds +
			(effectiveStartTime - this.playbackStartTime);
		const clipOffset = effectiveStartTime - clipStart;
		let actualStartTimestamp = startTimestamp;
		let actualClipOffset = clipOffset;

		if (startTimestamp >= audioContext.currentTime) {
			node.start(startTimestamp, clipOffset);
		} else {
			const lateOffset = audioContext.currentTime - startTimestamp;
			actualStartTimestamp = audioContext.currentTime;
			actualClipOffset = clipOffset + lateOffset;
			node.start(actualStartTimestamp, actualClipOffset);
		}

		this.scheduleClipGainAutomation({
			audioContext,
			clip,
			clipGain,
			startTimestamp: actualStartTimestamp,
			startLocalTime: actualClipOffset,
		});

		this.queuedSources.add(node);
		node.addEventListener("ended", () => {
			node.disconnect();
			clipGain.disconnect();
			this.queuedSources.delete(node);
		});
	}

	private waitUntilCaughtUp({
		timelineTime,
		targetAhead,
	}: {
		timelineTime: number;
		targetAhead: number;
	}): Promise<void> {
		return new Promise((resolve) => {
			const checkInterval = setInterval(() => {
				if (!this.editor.playback.getIsPlaying()) {
					clearInterval(checkInterval);
					resolve();
					return;
				}

				const playbackTime = this.getPlaybackTime();
				if (timelineTime - playbackTime < targetAhead) {
					clearInterval(checkInterval);
					resolve();
				}
			}, 100);
		});
	}

	private disposeSinks(): void {
		for (const iterator of this.clipIterators.values()) {
			void iterator.return();
		}
		this.clipIterators.clear();
		this.activeClipIds.clear();

		for (const input of this.inputs.values()) {
			input.dispose();
		}
		this.inputs.clear();
		this.sinks.clear();
	}

	private shouldUsePreparedClipBuffer({
		clip,
	}: {
		clip: AudioClipSource;
	}): boolean {
		return (
			this.hasCurveRetime({ clip }) ||
			hasVoiceEffect(clip.timelineElement.voiceEffect) ||
			hasEq(clip.timelineElement.eq) ||
			shouldMaintainPitch({
				rate: clip.retime?.rate ?? 1,
				maintainPitch: clip.retime?.maintainPitch,
			})
		);
	}

	private hasCurveRetime({ clip }: { clip: AudioClipSource }): boolean {
		return hasSpeedCurve(clip.retime);
	}

	private scheduleClipGainAutomation({
		audioContext,
		clip,
		clipGain,
		startTimestamp,
		startLocalTime,
	}: {
		audioContext: AudioContext;
		clip: AudioClipSource;
		clipGain: GainNode;
		startTimestamp: number;
		startLocalTime: number;
	}): void {
		clipGain.gain.cancelScheduledValues(startTimestamp);
		clipGain.gain.setValueAtTime(clip.volume, startTimestamp);

		if (!hasAnimatedVolume({ element: clip.timelineElement })) {
			return;
		}

		const points = buildAudioGainAutomation({
			element: clip.timelineElement,
			fromLocalTime: startLocalTime,
			toLocalTime: clip.duration,
		});

		if (points.length === 0) {
			return;
		}

		clipGain.gain.setValueAtTime(points[0].gain, startTimestamp);
		for (let index = 1; index < points.length; index++) {
			const point = points[index];
			const pointTimestamp =
				startTimestamp + (point.localTime - startLocalTime);
			if (pointTimestamp < audioContext.currentTime) {
				continue;
			}

			clipGain.gain.linearRampToValueAtTime(point.gain, pointTimestamp);
		}
	}

	private buildPreparedClipCacheKey({
		clip,
	}: {
		clip: AudioClipSource;
	}): string {
		return JSON.stringify({
			sourceKey: clip.sourceKey,
			duration: clip.duration,
			trimStart: clip.trimStart,
			trimEnd: clip.trimEnd,
			retime: clip.retime ?? null,
			voice: voiceEffectKey(clip.timelineElement.voiceEffect),
			eq: eqKey(clip.timelineElement.eq),
		});
	}

	/** Processed clips are kept while they are on the timeline as they are. */
	private prunePreparedBuffers(): void {
		const used = new Set(this.clips.map((clip) => this.buildPreparedClipCacheKey({ clip })));
		for (const key of this.preparedClipBuffers.keys()) {
			if (!used.has(key)) this.preparedClipBuffers.delete(key);
		}
	}

	private async getPreparedClipBuffer({
		clip,
	}: {
		clip: AudioClipSource;
	}): Promise<AudioBuffer | null> {
		const cacheKey = this.buildPreparedClipCacheKey({ clip });
		const existing = this.preparedClipBuffers.get(cacheKey);
		if (existing) {
			return existing;
		}

		const promise = (async () => {
			const audioContext = this.ensureAudioContext();
			if (!audioContext) {
				return null;
			}

			// Only the footage this clip shows.
			const decodedBuffer = await decodeAudioRange({
				file: clip.file,
				from: clip.trimStart,
				to:
					clip.trimStart +
					getSourceTimeAtClipTime({ clipTime: clip.duration, retime: clip.retime, unit: "seconds" }) +
					0.1,
				sampleRate: audioContext.sampleRate,
			}).catch((error) => {
				console.warn("Failed to decode clip audio:", error);
				return null;
			});
			if (!decodedBuffer) {
				return null;
			}

			const retimed = await renderRetimedBuffer({
				audioContext,
				sourceBuffer: decodedBuffer,
				trimStart: 0,
				clipDuration: clip.duration,
				retime: clip.retime,
				maintainPitch: clip.retime?.maintainPitch === true,
			});
			const voiced = await applyVoiceEffect({
				buffer: retimed,
				effect: clip.timelineElement.voiceEffect,
			});
			return applyEq(voiced, clip.timelineElement.eq);
		})();

		this.preparedClipBuffers.set(cacheKey, promise);
		return promise;
	}

	private async getAudioSink({
		clip,
	}: {
		clip: AudioClipSource;
	}): Promise<AudioBufferSink | null> {
		const existingSink = this.sinks.get(clip.sourceKey);
		if (existingSink) return existingSink;

		try {
			const input = new Input({
				source: new BlobSource(clip.file),
				formats: ALL_FORMATS,
			});
			const audioTrack = await input.getPrimaryAudioTrack();
			if (!audioTrack) {
				input.dispose();
				return null;
			}

			const sink = new AudioBufferSink(audioTrack);
			this.inputs.set(clip.sourceKey, input);
			this.sinks.set(clip.sourceKey, sink);
			return sink;
		} catch (error) {
			console.warn("Failed to initialize audio sink:", error);
			return null;
		}
	}
}
