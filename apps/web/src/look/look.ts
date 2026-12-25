// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** A clip's look, taken from one clip and given to others, part by part. */
import type { ElementAnimations } from "@/animation/types";
import type { ParamValues } from "@/params";
import { getBuiltInElementParams } from "@/params/registry";
import type { ElementType, TimelineElement } from "@/timeline";

export type LookPart = "text" | "color" | "frame" | "effects" | "mask" | "animation" | "blend" | "place" | "crop" | "sound";

interface Part {
	id: LookPart;
	name: string;
	/** The clips it makes sense on. */
	types: readonly ElementType[];
	/** Whole fields of the clip. */
	fields?: readonly string[];
	/** Settings in its params, by name or by the start of it. */
	params?: (key: string, type: ElementType) => boolean;
	/** Keyframes that belong to it. */
	moves?: (path: string) => boolean;
	/** Left out until it is asked for. */
	isExtra?: boolean;
}

const PICTURES = ["video", "image"] as const;
const LAYERS = ["video", "image", "text", "sticker", "graphic"] as const;
const ON_ALL_LAYERS = new Set(["opacity", "blendMode", "motionBlur", "edges"]);
const isText = (key: string) =>
	key !== "content" && !key.startsWith("transform.") && !ON_ALL_LAYERS.has(key) && getBuiltInElementParams({ type: "text" }).some((param) => param.key === key);
const SOUND = new Set(["volume", "audio.fadeIn", "audio.fadeOut"]);

export const LOOK_PARTS: readonly Part[] = [
	{ id: "text", name: "Font and letters", types: ["text"], params: (key, type) => type === "text" && isText(key), moves: isText },
	{ id: "color", name: "Filter and colors", types: PICTURES, fields: ["colorFilter", "grade"], moves: (path) => path.startsWith("filter.") },
	{ id: "frame", name: "Corners, border and shadow", types: PICTURES, fields: ["clipStyle"], moves: (path) => path.startsWith("style.") },
	{
		id: "effects",
		name: "Effects",
		types: LAYERS,
		fields: ["videoFx", "effects"],
		moves: (path) => path.startsWith("fx.") || path.startsWith("effects."),
	},
	{ id: "mask", name: "Mask", types: ["video", "image", "graphic"], fields: ["masks"], moves: (path) => path.startsWith("mask.") },
	{ id: "animation", name: "Animation", types: LAYERS, fields: ["motion", "textReveal", "letterAnim"] },
	{
		id: "blend",
		name: "Opacity and blending",
		types: LAYERS,
		params: (key) => ON_ALL_LAYERS.has(key),
		moves: (path) => path === "opacity",
	},
	{
		id: "place",
		name: "Position, size and turn",
		types: LAYERS,
		params: (key) => key.startsWith("transform."),
		moves: (path) => path.startsWith("transform."),
		isExtra: true,
	},
	{ id: "crop", name: "Crop", types: PICTURES, fields: ["crop"], isExtra: true },
	{
		id: "sound",
		name: "Sound",
		types: ["video", "audio"],
		fields: ["voiceEffect", "eq", "pan"],
		params: (key) => SOUND.has(key),
		moves: (path) => path === "volume",
		isExtra: true,
	},
];

/** Only for texts: a letter-by-letter animation means nothing to a picture. */
const TEXT_ONLY = new Set(["textReveal", "letterAnim"]);

const valueOf = (clip: TimelineElement, field: string) => (clip as unknown as Record<string, unknown>)[field];

/** The parts of this clip's look that these clips can take. */
export function sharedParts(from: TimelineElement, to: readonly TimelineElement[]): Part[] {
	return LOOK_PARTS.filter((part) => part.types.includes(from.type) && to.some((clip) => part.types.includes(clip.type)));
}

/** The change that gives a clip these parts of another clip's look. What the look lacks is taken away. */
export function lookPatch({
	from,
	to,
	parts,
}: {
	from: TimelineElement;
	to: TimelineElement;
	parts: ReadonlySet<LookPart>;
}): Partial<TimelineElement> {
	const patch: Record<string, unknown> = {};
	const params: ParamValues = { ...to.params };
	const animations: ElementAnimations = { ...to.animations };
	let touchesParams = false;
	let touchesMoves = false;
	for (const part of sharedParts(from, [to])) {
		if (!parts.has(part.id)) continue;
		for (const field of part.fields ?? []) {
			if (TEXT_ONLY.has(field) && to.type !== "text") continue;
			patch[field] = valueOf(from, field);
		}
		if (part.params) {
			touchesParams = true;
			for (const key of Object.keys(params)) if (part.params(key, to.type)) delete params[key];
			for (const [key, value] of Object.entries(from.params)) if (part.params(key, from.type)) params[key] = value;
		}
		if (part.moves) {
			touchesMoves = true;
			for (const path of Object.keys(animations)) if (part.moves(path)) delete animations[path];
			for (const [path, data] of Object.entries(from.animations ?? {})) if (part.moves(path)) animations[path] = data;
		}
	}
	if (touchesParams) patch.params = params;
	if (touchesMoves) patch.animations = Object.keys(animations).length > 0 ? animations : undefined;
	return structuredClone(patch) as Partial<TimelineElement>;
}
