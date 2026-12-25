// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Numbers of a clip that are not in its `params`: those of its mask, how
 * strong its effects and filter are, its colours and its frame. Each has a
 * path of its own, so it can move through keyframes like any other.
 */
import { hasKeyframesForPath, resolveAnimationPathValueAtTime, upsertPathKeyframe } from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import { type ClipStyle, DEFAULT_CLIP_STYLE } from "@/clip-style/style";
import { type ClipColorFilter, type ColorAdjust, DEFAULT_ADJUST, DEFAULT_COLOR_FILTER } from "@/filters/definitions";
import type { ClipFx } from "@/fx/definitions";
import { getMaskDefinition } from "@/masks";
import type { Mask } from "@/masks/types";
import { coerceParamValue, getParamChannelLayout, type NumberParamDefinition } from "@/params";
import type { TimelineElement } from "@/timeline";
import type { MediaTime } from "@/wasm";

export interface DeepSetting {
	param: NumberParamDefinition;
	value: number;
	write: (value: number) => Partial<TimelineElement>;
}

const MASK = "mask.";
const FX = "fx.";
const FILTER = "filter.";
const STYLE = "style.";
const FAMILIES = [MASK, FX, FILTER, STYLE];

export const maskPath = (maskId: string, key: string) => `${MASK}${maskId}.${key}`;
export const fxPath = (fxId: string) => `${FX}${fxId}.amount`;
export const filterPath = (key: "intensity" | keyof ColorAdjust) => `${FILTER}${key}`;
export const stylePath = (key: StyleNumber) => `${STYLE}${key}`;

export function isDeepPath(path: string): boolean {
	return FAMILIES.some((family) => path.startsWith(family));
}

const percent = { type: "number", step: 1 } as const;

const FILTER_PARAMS: Record<"intensity" | keyof ColorAdjust, NumberParamDefinition> = {
	intensity: { key: "intensity", label: "Filter strength", ...percent, default: 100, min: 0, max: 100, look: { unit: "%" } },
	brightness: { key: "brightness", label: "Brightness", ...percent, default: 0, min: -100, max: 100 },
	contrast: { key: "contrast", label: "Contrast", ...percent, default: 0, min: -100, max: 100 },
	saturation: { key: "saturation", label: "Saturation", ...percent, default: 0, min: -100, max: 100 },
	warmth: { key: "warmth", label: "Warmth", ...percent, default: 0, min: -100, max: 100 },
	hue: { key: "hue", label: "Hue", ...percent, default: 0, min: -180, max: 180, look: { unit: "°" } },
	fade: { key: "fade", label: "Faded look", ...percent, default: 0, min: 0, max: 100 },
};

type StyleNumber = "radius" | "border" | "shadowBlur" | "shadowDistance";
const STYLE_PARAMS: Record<StyleNumber, NumberParamDefinition> = {
	radius: { key: "radius", label: "Corners", ...percent, default: 0, min: 0, max: 100 },
	border: { key: "border", label: "Border", ...percent, default: 0, min: 0, max: 20 },
	shadowBlur: { key: "shadowBlur", label: "Shadow softness", ...percent, default: 40, min: 0, max: 100 },
	shadowDistance: { key: "shadowDistance", label: "Shadow distance", ...percent, default: 20, min: 0, max: 100 },
};

const FX_AMOUNT: NumberParamDefinition = {
	key: "amount",
	label: "Strength",
	type: "number",
	default: 0.5,
	min: 0,
	max: 1,
	step: 0.01,
	look: { times: 100, unit: "%" },
};

type Clip = TimelineElement;

/** The setting a path leads to on this clip, or null when the clip has no such thing (any more). */
export function deepSetting(clip: Clip, path: string): DeepSetting | null {
	if (path.startsWith(MASK) && "masks" in clip) {
		const [id, key] = split(path, MASK);
		const mask = clip.masks?.find((candidate) => candidate.id === id);
		const param = mask && getMaskDefinition(mask.type).params.find((candidate) => candidate.key === key);
		const value = mask && (mask.params as unknown as Record<string, unknown>)[key];
		if (param?.type !== "number" || typeof value !== "number") return null;
		return {
			param: asKept(param),
			value,
			write: (next) => ({ masks: clip.masks?.map((candidate) => (candidate.id === id ? withNumber(candidate, key, next) : candidate)) }),
		};
	}
	if (path.startsWith(FX)) {
		const [id] = split(path, FX);
		const fx = clip.videoFx?.find((candidate) => candidate.id === id);
		if (!fx) return null;
		return {
			param: FX_AMOUNT,
			value: fx.amount,
			write: (amount) => ({ videoFx: clip.videoFx?.map((candidate) => (candidate.id === id ? { ...candidate, amount } : candidate)) }),
		};
	}
	if (path.startsWith(FILTER)) {
		const key = path.slice(FILTER.length) as keyof typeof FILTER_PARAMS;
		const param = FILTER_PARAMS[key];
		if (!param || (clip.type !== "video" && clip.type !== "image")) return null;
		const filter = wholeFilter(clip.colorFilter);
		return {
			param,
			value: key === "intensity" ? filter.intensity : filter.adjust[key],
			write: (next) => ({ colorFilter: withFilterNumber(filter, key, next) }),
		};
	}
	if (path.startsWith(STYLE)) {
		const key = path.slice(STYLE.length) as StyleNumber;
		const param = STYLE_PARAMS[key];
		if (!param || (clip.type !== "video" && clip.type !== "image")) return null;
		const style: ClipStyle = { ...DEFAULT_CLIP_STYLE, ...clip.clipStyle };
		return { param, value: style[key], write: (next) => ({ clipStyle: { ...style, [key]: next } }) };
	}
	return null;
}

/**
 * Mask numbers name their limits the way they are shown ("1 to 500" percent).
 * Here they are named the way they are kept, so a keyframe is not rounded to
 * whole widths of the clip. A turn may go round more than once.
 */
function asKept(param: NumberParamDefinition): NumberParamDefinition {
	if (param.key === "rotation") return { ...param, min: -3600, max: 3600, look: { ...param.look, slider: [0, 360] } };
	const { displayMultiplier: times, ...rest } = param;
	if (times === undefined) return param;
	return {
		...rest,
		min: param.min / times,
		max: param.max === undefined ? undefined : param.max / times,
		step: param.step / times / 10,
		look: { ...param.look, times, unit: "%" },
	};
}

function split(path: string, family: string): [string, string] {
	const rest = path.slice(family.length);
	const dot = rest.indexOf(".");
	return dot < 0 ? [rest, ""] : [rest.slice(0, dot), rest.slice(dot + 1)];
}

function withNumber(mask: Mask, key: string, value: number): Mask {
	return { ...mask, params: { ...mask.params, [key]: value } } as Mask;
}

function wholeFilter(filter: ClipColorFilter | undefined): ClipColorFilter {
	return { ...DEFAULT_COLOR_FILTER, ...filter, adjust: { ...DEFAULT_ADJUST, ...filter?.adjust } };
}

function withFilterNumber(filter: ClipColorFilter, key: keyof typeof FILTER_PARAMS, value: number): ClipColorFilter {
	return key === "intensity" ? { ...filter, intensity: value } : { ...filter, adjust: { ...filter.adjust, [key]: value } };
}

// ------------------------------------------------- at one moment of the clip
type Animations = ElementAnimations | undefined;

/** The paths of a family that move; most clips have none. */
function moving(animations: Animations, family: string): string[] {
	if (!animations) return [];
	return Object.keys(animations).filter((path) => path.startsWith(family));
}

function numberOf(animations: Animations, path: string, localTime: number, fallbackValue: number): number {
	return resolveAnimationPathValueAtTime({ animations, propertyPath: path, localTime: Math.max(0, localTime), fallbackValue });
}

export function masksAt<T extends Mask[] | undefined>(masks: T, animations: Animations, localTime: number): T {
	const paths = moving(animations, MASK);
	if (!masks || paths.length === 0) return masks;
	return masks.map((mask) =>
		paths.reduce((now, path) => {
			const [id, key] = split(path, MASK);
			const value = (mask.params as unknown as Record<string, unknown>)[key];
			return id === mask.id && typeof value === "number" ? withNumber(now, key, numberOf(animations, path, localTime, value)) : now;
		}, mask),
	) as T;
}

export function fxAt(list: ClipFx[] | undefined, animations: Animations, localTime: number): ClipFx[] | undefined {
	if (!list || moving(animations, FX).length === 0) return list;
	return list.map((fx) => ({ ...fx, amount: numberOf(animations, fxPath(fx.id), localTime, fx.amount) }));
}

export function filterAt(
	filter: ClipColorFilter | undefined,
	animations: Animations,
	localTime: number,
): ClipColorFilter | undefined {
	const paths = moving(animations, FILTER);
	if (paths.length === 0) return filter;
	return paths.reduce((now, path) => {
		const key = path.slice(FILTER.length) as keyof typeof FILTER_PARAMS;
		if (!FILTER_PARAMS[key]) return now;
		const still = key === "intensity" ? now.intensity : now.adjust[key];
		return withFilterNumber(now, key, numberOf(animations, path, localTime, still));
	}, wholeFilter(filter));
}

export function hasMovingFilter(animations: Animations): boolean {
	return moving(animations, FILTER).length > 0;
}

export function styleAt(style: ClipStyle | undefined, animations: Animations, localTime: number): ClipStyle | undefined {
	const paths = moving(animations, STYLE);
	if (paths.length === 0) return style;
	const now: ClipStyle = { ...DEFAULT_CLIP_STYLE, ...style };
	for (const path of paths) {
		const key = path.slice(STYLE.length) as StyleNumber;
		if (STYLE_PARAMS[key]) now[key] = numberOf(animations, path, localTime, now[key]);
	}
	return now;
}

/** Without the keyframes of something that was taken off the clip. */
export function withoutMovesOf(animations: Animations, kind: "mask" | "fx", id: string): Animations {
	const gone = `${kind === "mask" ? MASK : FX}${id}.`;
	if (!animations || !Object.keys(animations).some((path) => path.startsWith(gone))) return animations;
	const rest = Object.fromEntries(Object.entries(animations).filter(([path]) => !path.startsWith(gone)));
	return Object.keys(rest).length > 0 ? rest : undefined;
}

/** The change that gives a mask these numbers now: a keyframe for those that move, simply set otherwise. */
export function maskPatch({
	clip,
	mask,
	localTime,
}: {
	clip: Clip & { masks?: Mask[] };
	/** As it should be. */
	mask: Mask;
	localTime: MediaTime;
}): Partial<TimelineElement> {
	const saved = clip.masks?.find((candidate) => candidate.id === mask.id);
	if (!saved) return {};
	let still = mask;
	let animations = clip.animations;
	for (const known of getMaskDefinition(mask.type).params) {
		if (known.type !== "number") continue;
		const param = asKept(known);
		const path = maskPath(mask.id, param.key);
		const wanted = (mask.params as unknown as Record<string, unknown>)[param.key];
		if (typeof wanted !== "number" || !hasKeyframesForPath({ animations, propertyPath: path })) continue;
		const now = (masksAt([saved], animations, localTime)[0].params as unknown as Record<string, number>)[param.key];
		if (Math.abs(now - wanted) > 1e-9) {
			animations = upsertPathKeyframe({
				animations,
				propertyPath: path,
				time: localTime,
				value: wanted,
				channelLayout: getParamChannelLayout({ param }),
				coerceValue: ({ value }) => coerceParamValue({ param, value }),
			});
		}
		// What it is without its keyframes stays as it was.
		still = withNumber(still, param.key, (saved.params as unknown as Record<string, number>)[param.key]);
	}
	return { animations, masks: clip.masks?.map((candidate) => (candidate.id === mask.id ? still : candidate)) } as Partial<TimelineElement>;
}
