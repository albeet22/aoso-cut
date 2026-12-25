// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { rootOf } from "@/stage/copies";
import { toast } from "sonner";
import type { EditorCore } from "@/core";
import type { TimelineElement, VideoElement } from "@/timeline";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { processMediaAssets } from "@/media/processing";
import { getSourceTimeAtClipTime } from "@/retime";
import { videoCache } from "@/services/video-cache/service";
import { FreezeFrameCommand } from "@/commands/timeline/element/freeze-frame";
import { generateUUID } from "@/utils/id";
import {
	TICKS_PER_SECOND,
	mediaTimeFromSeconds,
	roundMediaTime,
} from "@/wasm";
import { ReverseCancelledError, restoredTrims, reverseVideo } from "./reverse";
import { mirrorCurvePoints } from "@/retime/curve";
import type { RetimeConfig } from "@/timeline";

/** A reversed clip plays its speed curve back to front too. */
function mirroredRetime(retime: RetimeConfig | undefined): { retime?: RetimeConfig } {
	if (!retime?.curve) return {};
	return { retime: { ...retime, curve: { ...retime.curve, points: mirrorCurvePoints(retime.curve.points) } } };
}

/** Where a reversed clip came from, so Reverse can be undone without re-encoding. */
export type ReversedFrom = NonNullable<VideoElement["reversedFrom"]>;
type ReversibleVideo = VideoElement;

const FREEZE_SECONDS = 3;

function sourceDurationTicks(
	element: VideoElement,
	assetDurationSeconds: number | undefined,
): number {
	if (element.sourceDuration !== undefined) return element.sourceDuration;
	return (assetDurationSeconds ?? 0) * TICKS_PER_SECOND;
}

let reverseInFlight: AbortController | null = null;

export function isReversing(): boolean {
	return reverseInFlight !== null;
}

export function cancelReverse(): void {
	reverseInFlight?.abort();
}

/** Plays the clip backwards; pressing it again on a reversed clip restores it. */
export async function toggleReverse({
	editor,
	trackId,
	element,
}: {
	editor: EditorCore;
	trackId: string;
	element: ReversibleVideo;
}): Promise<void> {
	if (element.reversedFrom) {
		const restored = restoredTrims({
			reversedFrom: element.reversedFrom,
			trimStart: element.trimStart,
			trimEnd: element.trimEnd,
		});
		editor.timeline.updateElements({
			updates: [
				{
					trackId,
					elementId: element.id,
					patch: {
						mediaId: element.reversedFrom.mediaId,
						trimStart: roundMediaTime({ time: restored.trimStart }),
						trimEnd: roundMediaTime({ time: restored.trimEnd }),
						sourceDuration: element.reversedFrom.sourceDuration,
						reversedFrom: undefined,
						...mirroredRetime(element.retime),
					} as Partial<TimelineElement>,
				},
			],
		});
		toast.success("Clip plays forwards again");
		return;
	}

	if (reverseInFlight) {
		toast.info("A clip is already being reversed");
		return;
	}
	const project = editor.project.getActive();
	const asset = editor.media.getAssets().find((item) => item.id === element.mediaId);
	if (!asset) {
		toast.error("The video for this clip is missing");
		return;
	}

	const total = sourceDurationTicks(element, asset.duration);
	const startTicks = element.trimStart as number;
	const endTicks = total - (element.trimEnd as number);
	if (endTicks - startTicks <= 0) return;

	const controller = new AbortController();
	reverseInFlight = controller;
	const toastId = toast.loading("Reversing clip… 0%", {
		action: { label: "Cancel", onClick: () => controller.abort() },
	});
	try {
		const file = await reverseVideo({
			file: asset.file,
			start: startTicks / TICKS_PER_SECOND,
			end: endTicks / TICKS_PER_SECOND,
			signal: controller.signal,
			onProgress: (progress) =>
				toast.loading(`Reversing clip… ${Math.round(progress * 100)}%`, {
					id: toastId,
					action: { label: "Cancel", onClick: () => controller.abort() },
				}),
		});
		const [processed] = await processMediaAssets({ files: [file] });
		if (!processed) throw new Error("Could not read the reversed video");
		const added = await editor.media.addMediaAsset({
			projectId: project.metadata.id,
			asset: processed,
		});
		if (!added) throw new Error("Could not save the reversed video");

		const reversedFrom: ReversedFrom = {
			mediaId: element.mediaId,
			trimStart: element.trimStart,
			trimEnd: element.trimEnd,
			sourceDuration: element.sourceDuration,
		};
		editor.timeline.updateElements({
			updates: [
				{
					trackId,
					elementId: element.id,
					patch: {
						mediaId: added.id,
						trimStart: roundMediaTime({ time: 0 }),
						trimEnd: roundMediaTime({ time: 0 }),
						sourceDuration: roundMediaTime({ time: endTicks - startTicks }),
						reversedFrom,
						...mirroredRetime(element.retime),
					} as Partial<TimelineElement>,
				},
			],
		});
		toast.success("Clip reversed", { id: toastId, action: undefined });
	} catch (error) {
		if (error instanceof ReverseCancelledError) {
			toast.info("Reverse cancelled", { id: toastId, action: undefined });
		} else {
			console.error("Reverse failed:", error);
			toast.error("Couldn't reverse this clip", {
				id: toastId,
				action: undefined,
				description: error instanceof Error ? error.message : undefined,
			});
		}
	} finally {
		reverseInFlight = null;
	}
}

async function canvasToPng(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> {
	if ("convertToBlob" in canvas) {
		return canvas.convertToBlob({ type: "image/png" });
	}
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error("Could not capture the frame"))),
			"image/png",
		),
	);
}

/** Holds the frame under the playhead for a few seconds, like CapCut's Freeze. */
export async function freezeFrame({
	editor,
	trackId,
	element,
}: {
	editor: EditorCore;
	trackId: string;
	element: VideoElement;
}): Promise<void> {
	const time = editor.playback.getCurrentTime();
	const clipTime = (time as number) - (element.startTime as number);
	if (clipTime < 0 || clipTime >= (element.duration as number)) {
		toast.info("Move the playhead over this clip first");
		return;
	}
	const project = editor.project.getActive();
	const asset = editor.media.getAssets().find((item) => item.id === element.mediaId);
	if (!asset) {
		toast.error("The video for this clip is missing");
		return;
	}

	const toastId = toast.loading("Freezing frame…");
	try {
		const sourceTicks =
			(element.trimStart as number) +
			getSourceTimeAtClipTime({ clipTime, retime: element.retime });
		const frame = await videoCache.getFrameAt({
			mediaId: asset.id,
			file: asset.file,
			time: sourceTicks / TICKS_PER_SECOND,
			streamKey: "freeze-frame",
		});
		if (!frame) throw new Error("Could not read the frame");
		const png = await canvasToPng(frame.canvas);
		const base = asset.name.replace(/\.[^.]+$/, "");
		const file = new File([png], `${base} freeze.png`, { type: "image/png" });

		const [processed] = await processMediaAssets({ files: [file] });
		if (!processed) throw new Error("Could not read the frame image");
		const added = await editor.media.addMediaAsset({
			projectId: project.metadata.id,
			asset: processed,
		});
		if (!added) throw new Error("Could not save the frame image");

		const built = buildElementFromMedia({
			mediaId: added.id,
			mediaType: "image",
			name: `${element.name} freeze`,
			duration: mediaTimeFromSeconds({ seconds: FREEZE_SECONDS }),
			startTime: time,
		});
		// Same position, size and look as the clip it was taken from.
		const params = { ...built.params };
		for (const key of Object.keys(params)) {
			if (key in element.params) params[key] = element.params[key];
		}
		const still = {
			...built,
			id: generateUUID(),
			params,
			colorFilter: element.colorFilter,
			grade: element.grade,
			videoFx: element.videoFx,
			crop: element.crop,
			clipStyle: element.clipStyle,
			masks: element.masks,
			link: element.link,
			matte: element.matte,
			pieceOf: rootOf(element),
		} as TimelineElement;

		editor.command.execute({
			command: new FreezeFrameCommand({ trackId, elementId: element.id, time, still }),
		});
		toast.success(`Froze ${FREEZE_SECONDS}s at the playhead`, { id: toastId });
	} catch (error) {
		console.error("Freeze frame failed:", error);
		toast.error("Couldn't freeze this frame", {
			id: toastId,
			description: error instanceof Error ? error.message : undefined,
		});
	}
}
