import { elementPan, panChannelGain } from "@/timeline/track-mix";
import { withTrackMix } from "@/timeline/track-mix";
import type {
	AudioElement,
	VideoElement,
	LibraryAudioElement,
	RetimeConfig,
	SceneTracks,
} from "@/timeline";
import { shouldMaintainPitch } from "@/retime/rate";
import { applyVoiceEffect, hasVoiceEffect } from "@/audio-effects/voice-effects";
import { applyEq, hasEq } from "@/audio-effects/smart-audio";
import type { MediaAsset } from "@/media/types";
import { applyAudioMasteringToBuffer } from "@/media/audio-mastering";
import type { AudioCapableElement } from "@/timeline/audio-state";
import {
	hasAnimatedVolume,
	isElementMuted,
	resolveEffectiveAudioGain,
} from "@/timeline/audio-state";
import { doesElementHaveEnabledAudio } from "@/timeline/audio-separation";
import { canElementHaveAudio, hasMediaId } from "@/timeline/element-utils";
import { canTrackHaveAudio } from "@/timeline";
import { mediaSupportsAudio } from "@/media/media-utils";
import { getSourceTimeAtClipTime, renderRetimedBuffer } from "@/retime";
import { decodeAudioRange } from "@/media/decode-range";
import { clusterRanges, mixChannel, type SourceRange } from "@/media/mix";
import { TICKS_PER_SECOND } from "@/wasm";
import {
	computeRmsBuckets,
	type SampleBucket,
} from "@/media/waveform-summary";

/** The rate cameras and phones record at, so most videos need no resampling. */
const EXPORT_SAMPLE_RATE = 48000;
/** A little more than the clip shows, for the last sample and rounding. */
const DECODE_MARGIN_SECONDS = 0.1;

export function createAudioContext({
	sampleRate,
}: {
	sampleRate?: number;
} = {}): AudioContext {
	const AudioContextConstructor =
		window.AudioContext ||
		(window as typeof window & { webkitAudioContext?: typeof AudioContext })
			.webkitAudioContext;

	return new AudioContextConstructor(sampleRate ? { sampleRate } : undefined);
}

export interface DecodedAudio {
	samples: Float32Array;
	sampleRate: number;
}

export async function decodeAudioToFloat32({
	audioBlob,
	sampleRate,
}: {
	audioBlob: Blob;
	sampleRate?: number;
}): Promise<DecodedAudio> {
	const audioContext = createAudioContext({ sampleRate });
	const arrayBuffer = await audioBlob.arrayBuffer();
	let audioBuffer: AudioBuffer;
	try {
		audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
	} finally {
		// Browsers allow only a few open audio contexts; decoded data outlives it.
		void audioContext.close().catch(() => {});
	}

	// mix down to mono
	const numChannels = audioBuffer.numberOfChannels;
	const length = audioBuffer.length;
	const samples = new Float32Array(length);

	for (let i = 0; i < length; i++) {
		let sum = 0;
		for (let channel = 0; channel < numChannels; channel++) {
			sum += audioBuffer.getChannelData(channel)[i];
		}
		samples[i] = sum / numChannels;
	}

	return { samples, sampleRate: audioBuffer.sampleRate };
}

export interface AudibleElementCandidate {
	element: AudioElement | VideoElement;
	mediaAsset: MediaAsset | null;
}

export function collectAudibleCandidates({
	tracks,
	mediaAssets,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
}): AudibleElementCandidate[] {
	const mixed = withTrackMix(tracks);
	const allTracks = [...mixed.overlay, mixed.main, ...mixed.audio];
	const mediaMap = new Map(mediaAssets.map((a) => [a.id, a]));
	const candidates: AudibleElementCandidate[] = [];

	for (const track of allTracks) {
		if (canTrackHaveAudio(track) && track.muted) continue;

		for (const element of track.elements) {
			if (!canElementHaveAudio(element)) continue;
			if (element.duration <= 0) continue;

			const mediaAsset = hasMediaId(element)
				? (mediaMap.get(element.mediaId) ?? null)
				: null;
			if (!doesElementHaveEnabledAudio({ element, mediaAsset })) continue;

			candidates.push({ element, mediaAsset });
		}
	}

	return candidates;
}

export function timelineHasAudio({
	tracks,
	mediaAssets,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
}): boolean {
	return collectAudibleCandidates({ tracks, mediaAssets }).some(
		({ element }) => !isElementMuted({ element }),
	);
}

/**
 * The whole sound of a file. Files the demuxer can't read go through the
 * browser's own decoder.
 */
export async function resolveAudioBufferForAsset({
	asset,
	audioContext,
}: {
	asset: MediaAsset;
	audioContext: AudioContext;
}): Promise<AudioBuffer | null> {
	return decodeAssetRange({ asset, audioContext });
}

async function decodeAssetRange({
	asset,
	audioContext,
	from,
	to,
	signal,
}: {
	asset: MediaAsset;
	audioContext: AudioContext;
	from?: number;
	to?: number;
	signal?: AbortSignal;
}): Promise<AudioBuffer | null> {
	try {
		return await decodeAudioRange({
			file: asset.file,
			from,
			to,
			sampleRate: audioContext.sampleRate,
			signal,
		});
	} catch (error) {
		if (asset.type !== "audio") {
			console.warn("Failed to decode asset audio:", error);
			return null;
		}
	}
	try {
		const whole = await audioContext.decodeAudioData(await asset.file.arrayBuffer());
		return from ? cutBuffer({ buffer: whole, from }) : whole;
	} catch (error) {
		console.warn("Failed to decode audio asset:", error);
		return null;
	}
}

/** The buffer without its first `from` seconds. */
function cutBuffer({ buffer, from }: { buffer: AudioBuffer; from: number }): AudioBuffer | null {
	const skip = Math.round(from * buffer.sampleRate);
	if (skip >= buffer.length) return null;
	const cut = new AudioBuffer({
		length: buffer.length - skip,
		numberOfChannels: buffer.numberOfChannels,
		sampleRate: buffer.sampleRate,
	});
	for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
		cut.copyToChannel(buffer.getChannelData(channel).subarray(skip), channel);
	}
	return cut;
}

async function decodeLibraryAudio({
	element,
	audioContext,
}: {
	element: LibraryAudioElement;
	audioContext: AudioContext;
}): Promise<AudioBuffer | null> {
	try {
		if (element.buffer) return element.buffer;
		const response = await fetch(element.sourceUrl);
		if (!response.ok) {
			throw new Error(`Library audio fetch failed: ${response.status}`);
		}
		return await audioContext.decodeAudioData(await response.arrayBuffer());
	} catch (error) {
		console.warn("Failed to decode audio:", error);
		return null;
	}
}

export interface AudioClipSource {
	timelineElement: AudioCapableElement;
	id: string;
	sourceKey: string;
	file: File;
	startTime: number;
	duration: number;
	trimStart: number;
	trimEnd: number;
	volume: number;
	muted: boolean;
	retime?: RetimeConfig;
}

async function fetchLibraryAudioClip({
	element,
	muted,
	volume,
}: {
	element: LibraryAudioElement;
	muted: boolean;
	volume: number;
}): Promise<AudioClipSource | null> {
	try {
		const response = await fetch(element.sourceUrl);
		if (!response.ok) {
			throw new Error(`Library audio fetch failed: ${response.status}`);
		}

		const blob = await response.blob();
		const file = new File([blob], `${element.name}.mp3`, {
			type: "audio/mpeg",
		});

		return {
			timelineElement: element,
			id: element.id,
			sourceKey: element.id,
			file,
			startTime: element.startTime / TICKS_PER_SECOND,
			duration: element.duration / TICKS_PER_SECOND,
			trimStart: element.trimStart / TICKS_PER_SECOND,
			trimEnd: element.trimEnd / TICKS_PER_SECOND,
			volume,
			muted,
			retime: element.retime,
		};
	} catch (error) {
		console.warn("Failed to fetch library audio:", error);
		return null;
	}
}

function collectMediaAudioClip({
	element,
	mediaAsset,
	muted,
	volume,
}: {
	element: AudioCapableElement;
	mediaAsset: MediaAsset;
	muted: boolean;
	volume: number;
}): AudioClipSource {
	return {
		timelineElement: element,
		id: element.id,
		sourceKey: mediaAsset.id,
		file: mediaAsset.file,
		startTime: element.startTime / TICKS_PER_SECOND,
		duration: element.duration / TICKS_PER_SECOND,
		trimStart: element.trimStart / TICKS_PER_SECOND,
		trimEnd: element.trimEnd / TICKS_PER_SECOND,
		volume,
		muted,
		retime: element.retime,
	};
}

export async function collectAudioClips({
	tracks,
	mediaAssets,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
}): Promise<AudioClipSource[]> {
	const mixed = withTrackMix(tracks);
	const orderedTracks = [...mixed.overlay, mixed.main, ...mixed.audio];
	const clips: AudioClipSource[] = [];
	const mediaMap = new Map<string, MediaAsset>(
		mediaAssets.map((asset) => [asset.id, asset]),
	);
	const pendingLibraryClips: Array<Promise<AudioClipSource | null>> = [];

	for (const track of orderedTracks) {
		const isTrackMuted = canTrackHaveAudio(track) && track.muted;

		for (const element of track.elements) {
			if (!canElementHaveAudio(element)) continue;

			const mediaAsset = hasMediaId(element)
				? (mediaMap.get(element.mediaId) ?? null)
				: null;
			if (!doesElementHaveEnabledAudio({ element, mediaAsset })) continue;

			const muted = isTrackMuted || isElementMuted({ element });
			const volume = resolveEffectiveAudioGain({
				element,
				trackMuted: isTrackMuted,
				localTime: 0,
			});

			if (element.type === "audio") {
				if (element.sourceType === "upload") {
					const mediaAsset = mediaMap.get(element.mediaId);
					if (!mediaAsset) continue;

					clips.push(
						collectMediaAudioClip({
							element,
							mediaAsset,
							muted,
							volume,
						}),
					);
				} else {
					pendingLibraryClips.push(
						fetchLibraryAudioClip({ element, muted, volume }),
					);
				}
				continue;
			}

			if (element.type === "video") {
				if (mediaAsset && mediaSupportsAudio({ media: mediaAsset })) {
					clips.push(
						collectMediaAudioClip({
							element,
							mediaAsset,
							muted,
							volume,
						}),
					);
				}
			}
		}
	}

	const resolvedLibraryClips = await Promise.all(pendingLibraryClips);
	for (const clip of resolvedLibraryClips) {
		if (clip) clips.push(clip);
	}

	return clips;
}

export async function createTimelineAudioBuffer({
	tracks,
	mediaAssets,
	duration,
	sampleRate = EXPORT_SAMPLE_RATE,
	audioContext,
	onProgress,
	signal,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	duration: number;
	sampleRate?: number;
	audioContext?: AudioContext;
	/** 0..1 as clips are mixed. */
	onProgress?: (progress: number) => void;
	signal?: AbortSignal;
}): Promise<AudioBuffer | null> {
	// A context made here is closed when done: phones allow only a few open ones,
	// and the sound analysis calls this on every timeline change.
	const ownContext = audioContext ? null : createAudioContext({ sampleRate });
	const context = audioContext ?? (ownContext as AudioContext);
	try {
		return await mixTimelineAudio({ tracks, mediaAssets, duration, sampleRate, context, onProgress, signal });
	} finally {
		if (ownContext) void ownContext.close().catch(() => {});
	}
}

interface MixItem extends SourceRange {
	element: AudioCapableElement;
}

async function mixTimelineAudio({
	tracks,
	mediaAssets,
	duration,
	sampleRate,
	context,
	onProgress,
	signal,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	duration: number;
	sampleRate: number;
	context: AudioContext;
	onProgress?: (progress: number) => void;
	signal?: AbortSignal;
}): Promise<AudioBuffer | null> {
	// The parts of each file that are heard. Silenced clips aren't decoded.
	const byAsset = new Map<string, { asset: MediaAsset; items: MixItem[] }>();
	const library: LibraryAudioElement[] = [];
	for (const { element, mediaAsset } of collectAudibleCandidates({ tracks, mediaAssets })) {
		if (isElementMuted({ element })) continue;
		if (element.type === "audio" && element.sourceType === "library") {
			library.push(element);
			continue;
		}
		if (!mediaAsset) continue;
		if (element.type === "video" && !mediaSupportsAudio({ media: mediaAsset })) continue;
		const from = element.trimStart / TICKS_PER_SECOND;
		const span = getSourceTimeAtClipTime({ clipTime: element.duration, retime: element.retime }) / TICKS_PER_SECOND;
		const entry = byAsset.get(mediaAsset.id) ?? { asset: mediaAsset, items: [] };
		entry.items.push({ element, from, to: from + span + DECODE_MARGIN_SECONDS });
		byAsset.set(mediaAsset.id, entry);
	}

	const jobs: Array<{ weight: number; elements: AudioCapableElement[]; from: number; decode: () => Promise<AudioBuffer | null> }> = [];
	for (const { asset, items } of byAsset.values()) {
		for (const { from, to, items: group } of clusterRanges(items)) {
			jobs.push({
				weight: to - from,
				elements: group.map((item) => item.element),
				from,
				decode: () => decodeAssetRange({ asset, audioContext: context, from, to, signal }),
			});
		}
	}
	for (const element of library) {
		jobs.push({
			weight: element.duration / TICKS_PER_SECOND,
			elements: [element],
			from: 0,
			decode: () => decodeLibraryAudio({ element, audioContext: context }),
		});
	}
	if (jobs.length === 0) return null;

	const outputLength = Math.max(1, Math.ceil((duration / TICKS_PER_SECOND) * sampleRate));
	const outputBuffer = context.createBuffer(2, outputLength, sampleRate);
	const totalWeight = jobs.reduce((sum, job) => sum + job.weight, 0) || 1;
	let doneWeight = 0;
	let hasSound = false;

	// One file part at a time, so only one is in memory next to the mix.
	for (const job of jobs) {
		if (signal?.aborted) return null;
		const buffer = await job.decode();
		if (buffer) {
			for (const element of job.elements) {
				if (signal?.aborted) return null;
				await mixElement({ element, buffer, bufferStart: job.from, outputBuffer, sampleRate, context });
				hasSound = true;
			}
		}
		doneWeight += job.weight;
		onProgress?.(doneWeight / totalWeight);
	}
	if (!hasSound) return null;

	return await applyAudioMasteringToBuffer({ audioBuffer: outputBuffer });
}

async function mixElement({
	element,
	buffer,
	bufferStart,
	outputBuffer,
	sampleRate,
	context,
}: {
	element: AudioCapableElement;
	buffer: AudioBuffer;
	/** Where in the file the buffer begins (seconds). */
	bufferStart: number;
	outputBuffer: AudioBuffer;
	sampleRate: number;
	context: AudioContext;
}): Promise<void> {
	const { voiceEffect, eq, retime } = element;
	const clipDuration = element.duration / TICKS_PER_SECOND;
	const trimStart = Math.max(0, element.trimStart / TICKS_PER_SECOND - bufferStart);
	const needsRender =
		hasVoiceEffect(voiceEffect) ||
		hasEq(eq) ||
		shouldMaintainPitch({ rate: retime?.rate ?? 1, maintainPitch: retime?.maintainPitch });
	const rendered = needsRender
		? applyEq(
				await applyVoiceEffect({
					buffer: await renderRetimedBuffer({
						audioContext: context,
						sourceBuffer: buffer,
						trimStart,
						clipDuration,
						retime,
						maintainPitch: retime?.maintainPitch === true,
					}),
					effect: voiceEffect,
				}),
				eq,
			)
		: null;
	const source = rendered ?? buffer;
	const pan = elementPan(element);
	const gain = hasAnimatedVolume({ element })
		? (localTime: number) => resolveEffectiveAudioGain({ element, localTime })
		: resolveEffectiveAudioGain({ element, localTime: 0 });
	for (let channel = 0; channel < 2; channel++) {
		const side = panChannelGain(pan, channel);
		if (side === 0) continue;
		mixChannel({
			output: outputBuffer.getChannelData(channel),
			source: source.getChannelData(Math.min(channel, source.numberOfChannels - 1)),
			outputRate: sampleRate,
			sourceRate: source.sampleRate,
			start: element.startTime / TICKS_PER_SECOND,
			duration: clipDuration,
			sourceTime: rendered
				? (clipTime) => clipTime
				: (clipTime) => trimStart + getSourceTimeAtClipTime({ clipTime, retime, unit: "seconds" }),
			gain: typeof gain === "number" ? gain * side : (localTime) => gain(localTime) * side,
		});
	}
}

function collectPeakRange({
	buffer,
	count,
	startSample,
	endSample,
}: {
	buffer: AudioBuffer;
	count: number;
	startSample: number;
	endSample: number;
}): Float32Array {
	const channels = buffer.numberOfChannels;
	const peaks = new Float32Array(count);

	for (let c = 0; c < channels; c++) {
		const data = buffer.getChannelData(c);
		for (let i = 0; i < count; i++) {
			const { bucketStart: start, bucketEnd: end } = getSampleBucketRange({
				startSample,
				endSample,
				bucketIndex: i,
				bucketCount: count,
			});
			for (let j = start; j < end; j++) {
				const abs = Math.abs(data[j]);
				if (abs > peaks[i]) peaks[i] = abs;
			}
		}
	}

	return peaks;
}

export function extractPeakRange({
	buffer,
	count,
	startSample,
	endSample,
}: {
	buffer: AudioBuffer;
	count: number;
	startSample: number;
	endSample: number;
}): number[] {
	return Array.from(
		collectPeakRange({
			buffer,
			count,
			startSample,
			endSample,
		}),
	);
}

export function getSampleBucketRange({
	startSample,
	endSample,
	bucketIndex,
	bucketCount,
}: {
	startSample: number;
	endSample: number;
	bucketIndex: number;
	bucketCount: number;
}): {
	bucketStart: number;
	bucketEnd: number;
} {
	const rangeLength = Math.max(0, endSample - startSample);
	const bucketStart =
		startSample + Math.floor((bucketIndex * rangeLength) / bucketCount);
	const bucketEnd =
		startSample + Math.floor(((bucketIndex + 1) * rangeLength) / bucketCount);
	return {
		bucketStart,
		bucketEnd: Math.max(bucketStart, bucketEnd),
	};
}

export function extractRmsBuckets({
	buffer,
	buckets,
}: {
	buffer: AudioBuffer;
	buckets: SampleBucket[];
}): number[] {
	return computeRmsBuckets({ buffer, buckets });
}

/**
 * Computes per-bucket waveform amplitude using the maximum RMS over a short
 * analysis window inside each bucket.
 *
 * A naive mean-RMS over a whole bucket averages silence together with nearby
 * sound, which smears transitions (e.g. the onset of speech) across the
 * bucket and makes the waveform respond late. Taking the max over fixed
 * short windows (~20 ms) preserves the smooth, non-jittery RMS character
 * while making transitions land where they actually happen in the audio.
 *
 * Channels are combined per-window before taking the max, so the measure
 * reflects total energy regardless of stereo layout.
 */
export function extractRmsRange({
	buffer,
	count,
	startSample,
	endSample,
}: {
	buffer: AudioBuffer;
	count: number;
	startSample: number;
	endSample: number;
}): number[] {
	return extractRmsBuckets({
		buffer,
		buckets: Array.from({ length: count }, (_, bucketIndex) =>
			getSampleBucketRange({
				startSample,
				endSample,
				bucketIndex,
				bucketCount: count,
			}),
		),
	});
}
