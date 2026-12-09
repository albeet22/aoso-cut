// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Puts a finished recording on the timeline (one undo step). */
import { upsertPathKeyframe } from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import { DEFAULT_CLIP_STYLE } from "@/clip-style/style";
import { BatchCommand, InsertElementCommand } from "@/commands";
import type { Command } from "@/commands/base-command";
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import type { CreateTimelineElement, TimelineElement } from "@/timeline";
import { resolveAnimationTarget } from "@/timeline/animation-targets";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import { planAutoZoom, zoomKeyframes } from "./auto-zoom";
import type { RecordingResult } from "./recorder";

async function addFile(editor: EditorCore, file: File, seconds: number): Promise<MediaAsset | null> {
	const [processed] = await processMediaAssets({ files: [file] });
	if (!processed) return null;
	const duration = processed.duration && Number.isFinite(processed.duration) && processed.duration > 0 ? processed.duration : seconds;
	return editor.media.addMediaAsset({
		projectId: editor.project.getActive().metadata.id,
		asset: { ...processed, duration },
	});
}

function withKeys(element: CreateTimelineElement, keys: Array<{ path: string; time: number; value: number }>) {
	let animations: ElementAnimations | undefined;
	const probe = { ...element, id: "recording" } as TimelineElement;
	for (const key of keys) {
		const target = resolveAnimationTarget({ element: probe, path: key.path });
		if (!target) continue;
		animations = upsertPathKeyframe({
			animations,
			propertyPath: key.path,
			time: Math.round(key.time) as MediaTime,
			value: key.value,
			interpolation: "linear",
			channelLayout: target.channelLayout,
			coerceValue: target.coerceValue,
		});
	}
	return animations;
}

export async function addRecordingToTimeline(
	editor: EditorCore,
	result: RecordingResult,
	{ autoZoom }: { autoZoom: boolean },
): Promise<{ zooms: number }> {
	const screen = await addFile(editor, result.screen, result.seconds);
	if (!screen) throw new Error("The recording couldn't be read");
	const camera = result.camera ? await addFile(editor, result.camera, result.seconds) : null;

	const canvas = editor.project.getActive().settings.canvasSize;
	const mainTrack = editor.scenes.getActiveScene().tracks.main;
	const startTicks = mainTrack.elements.reduce((end, el) => Math.max(end, el.startTime + el.duration), 0) as MediaTime;
	const duration = mediaTimeFromSeconds({ seconds: screen.duration ?? result.seconds });
	const commands: Command[] = [];

	const screenElement = buildElementFromMedia({
		mediaId: screen.id,
		mediaType: "video",
		name: screen.name,
		duration,
		startTime: startTicks,
	});
	let zooms = 0;
	let animations: ElementAnimations | undefined;
	if (autoZoom && result.cursor.length > 0) {
		const segments = planAutoZoom(result.cursor, { duration: screen.duration ?? result.seconds });
		zooms = segments.length;
		const keys = zoomKeyframes(segments, {
			canvas,
			source: { width: screen.width || canvas.width, height: screen.height || canvas.height },
		});
		animations = withKeys(
			screenElement,
			keys.flatMap((k) => [
				{ path: "transform.scaleX", time: k.time * TICKS_PER_SECOND, value: k.scale },
				{ path: "transform.scaleY", time: k.time * TICKS_PER_SECOND, value: k.scale },
				{ path: "transform.positionX", time: k.time * TICKS_PER_SECOND, value: k.x },
				{ path: "transform.positionY", time: k.time * TICKS_PER_SECOND, value: k.y },
			]),
		);
	}
	commands.push(
		new InsertElementCommand({
			element: (animations ? { ...screenElement, animations } : screenElement) as CreateTimelineElement,
			placement: { mode: "explicit", trackId: mainTrack.id },
		}),
	);

	if (camera) {
		const cam = { width: camera.width || 1280, height: camera.height || 720 };
		const scale = 0.28;
		const contain = Math.min(canvas.width / cam.width, canvas.height / cam.height);
		const shownW = cam.width * contain * scale;
		const shownH = cam.height * contain * scale;
		const margin = Math.round(Math.min(canvas.width, canvas.height) * 0.04);
		const built = buildElementFromMedia({
			mediaId: camera.id,
			mediaType: "video",
			name: camera.name,
			duration: mediaTimeFromSeconds({ seconds: Math.min(camera.duration ?? result.seconds, screen.duration ?? result.seconds) }),
			startTime: startTicks,
		});
		commands.push(
			new InsertElementCommand({
				element: {
					...built,
					params: {
						...built.params,
						"transform.scaleX": scale,
						"transform.scaleY": scale,
						"transform.positionX": Math.round(canvas.width / 2 - shownW / 2 - margin),
						"transform.positionY": Math.round(canvas.height / 2 - shownH / 2 - margin),
					},
					clipStyle: { ...DEFAULT_CLIP_STYLE, radius: 30, border: 4, borderColor: "#ffffff", shadow: true },
				} as CreateTimelineElement,
				placement: { mode: "auto" },
			}),
		);
	}

	const batch = new BatchCommand(commands);
	batch.label = "Recording";
	editor.command.execute({ command: batch });
	editor.playback.seek({ time: startTicks });
	return { zooms };
}
