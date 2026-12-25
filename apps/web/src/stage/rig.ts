// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** What a layer hangs on: the layer that carries it, and the camera that looks at it. */
import type { ElementAnimations } from "@/animation/types";
import type { ClipMotion } from "@/motion/definitions";
import { resolveMotionFrame } from "@/motion/runtime";
import { buildTransformFromParams, type Transform } from "@/rendering";
import { resolveTransformAtTime } from "@/rendering/animation-values";
import type { TimelineElement, TimelineTrack, VisualElement } from "@/timeline";
import { rootOf } from "./copies";
import { isVisualElement } from "@/timeline/element-utils";
import { withFrame } from "@/transitions/apply";
import { CAMERA, type CameraClip, cameraPoseAt, isCameraOn } from "./camera";
import {
	type CameraPose,
	type FrameSize,
	type Homography,
	invert,
	multiply,
	onScreen,
	type Placement,
	placementOf,
	UNMOVED,
	viewOf,
} from "./matrix";

/** Saved with a clip that another one carries. */
export interface LayerLink {
	/** The clip that carries it. */
	to: string;
	/** Where that clip was when they were joined: only what it does from there on is passed on. */
	at: number[];
}

/** A clip that carries others. */
interface Carrier {
	startTime: number;
	duration: number;
	transform: Transform;
	animations?: ElementAnimations;
	motion?: ClipMotion;
	carried?: Carried;
}

interface Carried {
	/** The clip, or every piece it was cut into. */
	by: Carrier[];
	/** Undoes where the carrier was when they were joined. */
	back: Placement;
}

export interface Rig {
	carried?: Carried;
	/** Cameras on the tracks above, the nearest first. */
	cameras?: CameraClip[];
}

/** What everything on one track is seen through at one moment. */
export interface View {
	/** Carried along and looked at: goes in front of a layer's own placement. */
	before: Placement;
	zoom: number;
	pose?: CameraPose;
}

export const PLAIN_VIEW: View = { before: UNMOVED, zoom: 1 };

function placeOfCarrier(by: Carrier, time: number, frame: FrameSize): Placement {
	const clipTime = time - by.startTime;
	const transform = resolveTransformAtTime({
		baseTransform: by.transform,
		animations: by.animations,
		// Before and after its own time it stays where it began and ended.
		localTime: Math.min(by.duration, Math.max(0, clipTime)),
	});
	const inside = clipTime >= 0 && clipTime < by.duration;
	const moved = withFrame({
		transform,
		frame: inside ? resolveMotionFrame({ motion: by.motion, clipTime, duration: by.duration }) : null,
		...frame,
	});
	const own = placementOf(moved);
	return by.carried ? multiply(carry(by.carried, time, frame), own) : own;
}

/** The piece that is on screen, or else the nearest one. */
function pieceAt(pieces: Carrier[], time: number): Carrier {
	const away = ({ startTime, duration }: Carrier) => Math.max(startTime - time, time - (startTime + duration) + 1, 0);
	return pieces.reduce((best, piece) => (away(piece) < away(best) ? piece : best));
}

function carry({ by, back }: Carried, time: number, frame: FrameSize): Placement {
	return multiply(placeOfCarrier(pieceAt(by, time), time, frame), back);
}

export function viewAt(rig: Rig | undefined, time: number, frame: FrameSize): View {
	if (!rig) return PLAIN_VIEW;
	const carried = rig.carried ? carry(rig.carried, time, frame) : UNMOVED;
	const camera = rig.cameras?.find((candidate) => isCameraOn(candidate, time));
	if (!camera) return { before: carried, zoom: 1 };
	const pose = cameraPoseAt(camera, time, frame);
	return { before: multiply(viewOf(pose), carried), zoom: pose.zoom, pose };
}

/** From the layer's own plane to the frame. */
export function seenThrough(view: View, transform: Transform, frame: FrameSize): Homography {
	return onScreen({ placement: multiply(view.before, placementOf(transform)), frame, zoom: view.zoom });
}

/** From a layer's position to the frame, for a layer standing at this depth: what a finger moves it over. */
export function groundOf(view: View, depth: number, frame: FrameSize): Homography {
	return onScreen({ placement: multiply(view.before, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, depth]), frame, zoom: view.zoom });
}

/** Finds clips by id, and what carries each of them. */
function findCarriers(tracks: readonly TimelineTrack[]) {
	let byRoot: Map<string, VisualElement[]> | null = null;
	const find = (id: string) => {
		if (!byRoot) {
			byRoot = new Map();
			for (const track of tracks) {
				for (const element of track.elements as TimelineElement[]) {
					if (!isVisualElement(element)) continue;
					const root = rootOf(element);
					byRoot.set(root, [...(byRoot.get(root) ?? []), element]);
				}
			}
		}
		return byRoot.get(id) ?? [];
	};
	const asCarrier = (element: VisualElement, seen: readonly string[]): Carrier => ({
		startTime: element.startTime,
		duration: element.duration,
		transform: buildTransformFromParams({ params: element.params }),
		animations: element.animations,
		motion: element.motion,
		carried: carriedBy(element, seen),
	});
	/** `seen` stops two clips that carry each other from going round for ever. */
	const carriedBy = (element: TimelineElement, seen: readonly string[]): Carried | undefined => {
		const link = element.link;
		if (!link || seen.includes(link.to)) return undefined;
		const by = find(link.to);
		const back = by.length > 0 && link.at.length === 12 ? invert(link.at) : null;
		return back ? { back, by: by.map((piece) => asCarrier(piece, [...seen, link.to])) } : undefined;
	};
	return { asCarrier, carriedBy };
}

/** Where a clip is, with whatever carries it but without any camera. */
export function placeInScene(tracks: readonly TimelineTrack[], element: VisualElement, time: number, frame: FrameSize): Placement {
	return placeOfCarrier(findCarriers(tracks).asCarrier(element, [rootOf(element)]), time, frame);
}

/** Works out what each clip hangs on. `tracks` run from the bottom to the top; hidden ones carry but do not look. */
export function buildRigs(tracks: readonly TimelineTrack[]): (element: TimelineElement, trackIndex: number) => Rig | undefined {
	const isShown = (item: object) => !("hidden" in item && item.hidden);
	const cameras = tracks.map((track) =>
		isShown(track)
			? (track.elements as TimelineElement[]).filter(
					(element): element is Extract<TimelineElement, { type: "effect" }> =>
						element.type === "effect" && element.effectType === CAMERA && isShown(element),
				)
			: [],
	);
	const hasCameras = cameras.some((list) => list.length > 0);
	const { carriedBy } = findCarriers(tracks);

	return (element, trackIndex) => {
		if (!element.link && !hasCameras) return undefined;
		const above = hasCameras ? cameras.slice(trackIndex + 1).flat() : [];
		const carried = carriedBy(element, [rootOf(element)]);
		if (!carried && above.length === 0) return undefined;
		return { ...(carried && { carried }), ...(above.length > 0 && { cameras: above }) };
	};
}

/** Whether joining `child` to `parent` would make a clip carry itself. */
export function wouldCircle({
	childId,
	parentId,
	linkOf,
}: {
	childId: string;
	parentId: string;
	linkOf: (id: string) => LayerLink | undefined;
}): boolean {
	const seen = new Set<string>();
	for (let id: string | undefined = parentId; id && !seen.has(id); id = linkOf(id)?.to) {
		if (id === childId) return true;
		seen.add(id);
	}
	return false;
}
