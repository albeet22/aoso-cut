import { TICKS_PER_SECOND } from "@/wasm";
import { hasKeyframesForPath } from "@/animation/keyframe-query";
import { resolveNumberAtTime } from "@/animation/values";
import { VOLUME_DB_MAX, VOLUME_DB_MIN } from "./audio-constants";
import { duckMultiplier } from "@/audio-effects/smart-audio";
import type { TimelineElement } from "./types";
const DEFAULT_STEP_SECONDS = 1 / 60;

export type AudioCapableElement = Extract<
	TimelineElement,
	{ type: "audio" | "video" }
>;

export function clampDb(value: number): number {
	if (!Number.isFinite(value)) {
		return 0;
	}

	return Math.min(VOLUME_DB_MAX, Math.max(VOLUME_DB_MIN, value));
}

export function dBToLinear(db: number): number {
	return 10 ** (clampDb(db) / 20);
}

export function getElementVolume({
	element,
}: {
	element: AudioCapableElement;
}): number {
	const value = element.params.volume;
	return typeof value === "number" ? value : 0;
}

export function isElementMuted({
	element,
}: {
	element: AudioCapableElement;
}): boolean {
	return element.params.muted === true;
}

/** Fade lengths in seconds, read from the clip's params. */
export function getAudioFades({ element }: { element: AudioCapableElement }): {
	fadeIn: number;
	fadeOut: number;
} {
	const read = (key: string) => {
		const value = element.params[key];
		return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
	};
	return { fadeIn: read("audio.fadeIn"), fadeOut: read("audio.fadeOut") };
}

/** Gain multiplier (0..1) from the clip's fades at `localTime` seconds. */
export function resolveFadeMultiplier({
	element,
	localTime,
}: {
	element: AudioCapableElement;
	localTime: number;
}): number {
	const { fadeIn, fadeOut } = getAudioFades({ element });
	if (fadeIn <= 0 && fadeOut <= 0) return 1;
	const total = element.duration / TICKS_PER_SECOND;
	// Fades share the clip when it is too short for both.
	const scale = fadeIn + fadeOut > total && total > 0 ? total / (fadeIn + fadeOut) : 1;
	const inLen = fadeIn * scale;
	const outLen = fadeOut * scale;
	let gain = 1;
	if (inLen > 0 && localTime < inLen) {
		gain *= Math.sin((Math.max(0, localTime) / inLen) * (Math.PI / 2));
	}
	if (outLen > 0 && localTime > total - outLen) {
		gain *= Math.sin((Math.max(0, total - localTime) / outLen) * (Math.PI / 2));
	}
	return Math.min(1, Math.max(0, gain));
}

export function hasAnimatedVolume({
	element,
}: {
	element: AudioCapableElement;
}): boolean {
	const { fadeIn, fadeOut } = getAudioFades({ element });
	return (
		fadeIn > 0 ||
		fadeOut > 0 ||
		Boolean(element.duck?.intervals.length) ||
		hasKeyframesForPath({
			animations: element.animations,
			propertyPath: "volume",
		})
	);
}


export function resolveEffectiveAudioGain({
	element,
	trackMuted = false,
	localTime,
}: {
	element: AudioCapableElement;
	trackMuted?: boolean;
	localTime: number;
}): number {
	if (trackMuted || isElementMuted({ element })) {
		return 0;
	}

	const resolvedDb = resolveNumberAtTime({
		baseValue: getElementVolume({ element }),
		animations: element.animations,
		propertyPath: "volume",
		localTime: Math.round(localTime * TICKS_PER_SECOND),
	});

	const loudness = element.loudness?.gainDb ?? 0;
	const duck = duckMultiplier(element.duck, element.startTime / TICKS_PER_SECOND + localTime);
	return (
		dBToLinear(resolvedDb) *
		(element.mixGain ?? 1) *
		(loudness !== 0 ? 10 ** (loudness / 20) : 1) *
		duck *
		resolveFadeMultiplier({ element, localTime })
	);
}

export function buildWaveformGainSamples({
	element,
	count,
}: {
	element: AudioCapableElement;
	count: number;
}): number[] {
	const durationSeconds = element.duration / TICKS_PER_SECOND;
	return Array.from({ length: count }, (_, i) => {
		const localTime = ((i + 0.5) / count) * durationSeconds;
		return resolveEffectiveAudioGain({ element, localTime });
	});
}

export function buildAudioGainAutomation({
	element,
	trackMuted = false,
	fromLocalTime,
	toLocalTime,
	stepSeconds = DEFAULT_STEP_SECONDS,
}: {
	element: AudioCapableElement;
	trackMuted?: boolean;
	fromLocalTime: number;
	toLocalTime: number;
	stepSeconds?: number;
}): Array<{ localTime: number; gain: number }> {
	const startTime = Math.max(0, fromLocalTime);
	const endTime = Math.max(startTime, toLocalTime);
	const safeStep =
		Number.isFinite(stepSeconds) && stepSeconds > 0
			? stepSeconds
			: DEFAULT_STEP_SECONDS;
	const points: Array<{ localTime: number; gain: number }> = [];

	for (let localTime = startTime; localTime < endTime; localTime += safeStep) {
		points.push({
			localTime,
			gain: resolveEffectiveAudioGain({
				element,
				trackMuted,
				localTime,
			}),
		});
	}

	points.push({
		localTime: endTime,
		gain: resolveEffectiveAudioGain({
			element,
			trackMuted,
			localTime: endTime,
		}),
	});

	return points;
}
