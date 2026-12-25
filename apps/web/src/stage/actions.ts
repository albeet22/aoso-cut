// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { BatchCommand, InsertElementCommand, UpdateElementsCommand } from "@/commands";
import type { EditorCore } from "@/core";
import { CONTROL_GRAPHIC } from "@/graphics/definitions/control";
import type { EffectElement, ElementRef, TimelineElement, VisualElement } from "@/timeline";
import { buildEffectElement, buildGraphicElement, isVisualElement } from "@/timeline/element-utils";
import { type MediaTime, mediaTimeFromSeconds, TICKS_PER_SECOND } from "@/wasm";
import { CAMERA } from "./camera";
import { rootOf } from "./copies";
import { linkPatch, tracksUpwards } from "./link";
import { focalLength, type FrameSize } from "./matrix";
import { type CameraMove, cameraMove } from "./moves";
import { placeInScene } from "./rig";

type Ref = Pick<ElementRef, "trackId" | "elementId">;
const frameOf = (editor: EditorCore): FrameSize => editor.project.getActive().settings.canvasSize;

/** A clip this long is filmed whole; in a longer one the camera starts at the playhead. */
const WHOLE_CLIP_SECONDS = 10;
const CAMERA_SECONDS = 4;

/** Puts a camera over the clip at the playhead. */
export function addCamera(editor: EditorCore, move: CameraMove): void {
	const now = editor.playback.getCurrentTime();
	const under = editor.scenes
		.getActiveScene()
		.tracks.main.elements.find((element) => now >= element.startTime && now < element.startTime + element.duration);
	const isWhole = under && under.duration <= WHOLE_CLIP_SECONDS * TICKS_PER_SECOND;
	const duration = isWhole ? under.duration : mediaTimeFromSeconds({ seconds: CAMERA_SECONDS });
	const element = buildEffectElement({ effectType: CAMERA, startTime: isWhole ? under.startTime : now, duration });
	const { params, animations } = cameraMove({ move, duration, frame: frameOf(editor) });
	editor.timeline.insertElement({
		placement: { mode: "auto", trackType: "effect" },
		element: {
			...element,
			name: move.id === "still" ? element.name : move.name,
			params: { ...element.params, ...params },
			...(animations && { animations }),
		},
	});
}

/** Joins clips to the one that carries them, or parts them (`to` null). */
export function linkClips(editor: EditorCore, refs: readonly Ref[], to: VisualElement | null): void {
	const { tracks } = editor.scenes.getActiveScene();
	const updates = editor.timeline.getElementsWithTracks({ elements: [...refs] as ElementRef[] }).flatMap(({ track, element }) =>
		isVisualElement(element)
			? [
					{
						trackId: track.id,
						elementId: element.id,
						patch: linkPatch({ tracks, element, to, time: editor.playback.getCurrentTime(), frame: frameOf(editor) }),
					},
				]
			: [],
	);
	if (updates.length > 0) editor.timeline.updateElements({ updates });
}

/** Adds an invisible layer in the middle of these clips that carries them all. */
export function addControlLayer(editor: EditorCore, refs: readonly Ref[]): void {
	const { tracks } = editor.scenes.getActiveScene();
	const frame = frameOf(editor);
	const time = editor.playback.getCurrentTime();
	const picked = editor.timeline
		.getElementsWithTracks({ elements: [...refs] as ElementRef[] })
		.flatMap(({ track, element }) => (isVisualElement(element) ? [{ track, element }] : []));
	// A clip that one of the others carries comes along anyway.
	const ids = new Set(picked.map(({ element }) => rootOf(element)));
	const loose = picked.filter(({ element }) => !element.link || !ids.has(element.link.to));
	if (loose.length === 0) return;

	const places = loose.map(({ element }) => placeInScene(tracksUpwards(tracks), element, time, frame));
	const average = (at: 3 | 7) => Math.round(places.reduce((sum, place) => sum + place[at], 0) / places.length);
	const startTime = Math.min(...loose.map(({ element }) => element.startTime)) as MediaTime;
	const end = Math.max(...loose.map(({ element }) => element.startTime + element.duration));
	const plain = buildGraphicElement({ definitionId: CONTROL_GRAPHIC, name: "Control layer", startTime });
	const control = {
		...plain,
		duration: (end - startTime) as MediaTime,
		params: {
			...plain.params,
			"transform.positionX": average(3),
			"transform.positionY": average(7),
			"transform.scaleX": 0.3,
			"transform.scaleY": 0.3,
		},
	};
	const insert = new InsertElementCommand({ element: control, placement: { mode: "auto", trackType: "graphic" } });
	const to = { ...control, id: insert.getElementId() } as VisualElement;
	editor.command.execute({
		command: new BatchCommand([
			insert,
			new UpdateElementsCommand({
				updates: loose.map(({ track, element }) => ({
					trackId: track.id,
					elementId: element.id,
					patch: linkPatch({ tracks, element, to, time, frame }),
				})),
			}),
		]),
	});
	editor.selection.setSelectedElements({ elements: [{ trackId: insert.getTrackId() ?? "", elementId: insert.getElementId() }] });
}

/** How far apart two layers are put, in how far away the viewer stands. */
const STEP = 0.16;

/** A depth for each of so many layers, the lowest at the back. */
export function depthsFor(count: number, frame: FrameSize): number[] {
	return Array.from({ length: count }, (_, i) => Math.round(((count - 1) / 2 - i) * STEP * focalLength(frame)));
}

/** Puts a layer at a depth. It grows as much as it moves away, so it looks the same until the camera moves. */
export function depthPatch(element: VisualElement, depth: number, frame: FrameSize): Partial<TimelineElement> {
	const far = focalLength(frame);
	const was = Number(element.params["transform.depth"] ?? 0);
	const grow = (1 + depth / far) / (1 + was / far);
	const times = (name: string, usual: number) => Number(element.params[name] ?? usual) * grow;
	return {
		params: {
			...element.params,
			"transform.depth": depth,
			"transform.scaleX": times("transform.scaleX", 1),
			"transform.scaleY": times("transform.scaleY", 1),
			"transform.positionX": times("transform.positionX", 0),
			"transform.positionY": times("transform.positionY", 0),
		},
	} as Partial<TimelineElement>;
}

/** The clips a camera sees that are not carried by others, from the bottom to the top. */
export function layersBelow(editor: EditorCore, camera: EffectElement): Array<{ trackId: string; element: VisualElement }> {
	const tracks = tracksUpwards(editor.scenes.getActiveScene().tracks);
	const own = tracks.findIndex((track) => track.elements.some((element) => element.id === camera.id));
	const end = camera.startTime + camera.duration;
	return tracks.slice(0, Math.max(0, own)).flatMap((track) =>
		(track.elements as TimelineElement[])
			.filter(isVisualElement)
			.filter((element) => !element.link && element.startTime < end && element.startTime + element.duration > camera.startTime)
			.map((element) => ({ trackId: track.id, element })),
	);
}

/** Puts the tracks under a camera at different depths. Gives how many there are; one alone stays where it is. */
export function spreadInDepth(editor: EditorCore, camera: EffectElement): number {
	const layers = layersBelow(editor, camera);
	// Clips one after the other on a track share its depth.
	const tracks = [...new Set(layers.map(({ trackId }) => trackId))];
	if (tracks.length < 2) return tracks.length;
	const frame = frameOf(editor);
	const depths = depthsFor(tracks.length, frame);
	editor.timeline.updateElements({
		updates: layers.map(({ trackId, element }) => ({
			trackId,
			elementId: element.id,
			patch: depthPatch(element, depths[tracks.indexOf(trackId)], frame),
		})),
	});
	return tracks.length;
}
