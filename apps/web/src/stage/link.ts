// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { hasKeyframesForPath } from "@/animation";
import type { SceneTracks, TimelineElement, TimelineTrack, VisualElement } from "@/timeline";
import { isVisualElement } from "@/timeline/element-utils";
import { flatTransform, type FrameSize, multiply, onScreen, placementOf } from "./matrix";
import { buildTransformFromParams } from "@/rendering";
import { resolveTransformAtTime } from "@/rendering/animation-values";
import { rootOf } from "./copies";
import { placeInScene, wouldCircle } from "./rig";

/** From the bottom to the top, as the renderer goes through them. */
export function tracksUpwards(tracks: SceneTracks): TimelineTrack[] {
	return [...tracks.overlay, tracks.main].reverse();
}

export interface LayerChoice {
	id: string;
	name: string;
	type: VisualElement["type"];
}

/** What a clip is called in a list: a text by its words. */
export function layerName(element: TimelineElement): string {
	const words = element.type === "text" ? String(element.params.content ?? "").trim().replace(/\s+/g, " ") : "";
	const name = words || element.name;
	return name.length > 28 ? `${name.slice(0, 27)}…` : name;
}

/** The other clips on screen at some time together with this one, the top one first. */
export function layersBeside(tracks: SceneTracks, element: TimelineElement): VisualElement[] {
	const end = element.startTime + element.duration;
	const seen = new Set([rootOf(element)]);
	return tracksUpwards(tracks)
		.reverse()
		.flatMap((track) => track.elements as TimelineElement[])
		.filter(isVisualElement)
		.filter((other) => {
			// A clip that was cut up is one choice.
			if (seen.has(rootOf(other)) || other.startTime >= end || other.startTime + other.duration <= element.startTime) return false;
			seen.add(rootOf(other));
			return true;
		});
}

/** The clips that could carry this one without going round in a circle. */
export function possibleCarriers(tracks: SceneTracks, element: TimelineElement): VisualElement[] {
	const links = new Map(tracksUpwards(tracks).flatMap((track) => (track.elements as TimelineElement[]).map((other) => [rootOf(other), other.link])));
	return layersBeside(tracks, element).filter(
		(other) => !wouldCircle({ childId: rootOf(element), parentId: rootOf(other), linkOf: (id) => links.get(id) }),
	);
}

const MOVES = ["transform.positionX", "transform.positionY", "transform.scaleX", "transform.scaleY", "transform.rotate"];

/**
 * Joins a clip to the one that is to carry it, or parts them (`to` null).
 * Either way it stays where it is seen at this moment, unless keyframes of its
 * own say where it has to be.
 */
export function linkPatch({
	tracks,
	element,
	to,
	time,
	frame,
}: {
	tracks: SceneTracks;
	element: VisualElement;
	to: VisualElement | null;
	time: number;
	frame: FrameSize;
}): Partial<TimelineElement> {
	const upwards = tracksUpwards(tracks);
	const link = to ? { to: rootOf(to), at: [...placeInScene(upwards, to, time, frame)] } : undefined;
	const hasMoves = MOVES.some((propertyPath) => hasKeyframesForPath({ animations: element.animations, propertyPath }));
	if (!element.link || hasMoves) return { link };

	const own = resolveTransformAtTime({
		baseTransform: buildTransformFromParams({ params: element.params }),
		animations: element.animations,
		localTime: Math.min(element.duration, Math.max(0, time - element.startTime)),
	});
	// Its turn in space and depth stay its own; the rest is what it looked like when carried.
	const { turnX: _x, turnY: _y, depth: _depth, ...flat } = own;
	const undoMotion = { ...element, motion: undefined };
	const carried = placeInScene(upwards, undoMotion, time, frame);
	const isFlat = !own.turnX && !own.turnY && !own.depth;
	const placement = isFlat ? carried : multiply(carriedOnly(upwards, undoMotion, time, frame), placementOf(flat));
	const seen = flatTransform(onScreen({ placement, frame }), frame);
	if (!seen) return { link };
	return {
		link,
		params: {
			...element.params,
			"transform.positionX": seen.position.x,
			"transform.positionY": seen.position.y,
			"transform.scaleX": seen.scaleX,
			"transform.scaleY": seen.scaleY,
			"transform.rotate": seen.rotate,
		},
	} as Partial<TimelineElement>;
}

/** Only what the carrier adds, for a clip that is itself plain. */
function carriedOnly(tracks: readonly TimelineTrack[], element: VisualElement, time: number, frame: FrameSize) {
	return placeInScene(tracks, { ...element, params: {}, animations: undefined } as VisualElement, time, frame);
}
