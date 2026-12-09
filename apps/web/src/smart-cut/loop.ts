// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Repeat and boomerang (forwards, then backwards) for a video clip. */
import { toast } from "sonner";
import { TracksSnapshotCommand } from "@/commands/timeline";
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import { getSourceSpanAtClipTime } from "@/retime";
import { mirrorCurvePoints } from "@/retime/curve";
import { ReverseCancelledError, reverseVideo } from "@/speed/reverse";
import type { TimelineElement, VideoElement } from "@/timeline";
import { TICKS_PER_SECOND, roundMediaTime } from "@/wasm";
import { sequenceClip } from "./ranges";

function commit(editor: EditorCore, after: ReturnType<typeof sequenceClip>["tracks"], label: string) {
	const before = editor.scenes.getActiveScene().tracks;
	const command = new TracksSnapshotCommand({ before, after });
	command.label = label;
	editor.command.execute({ command });
}

/** Plays the clip `times` times in a row. */
export function repeatClip(editor: EditorCore, trackId: string, element: TimelineElement, times: number): void {
	const tracks = editor.scenes.getActiveScene().tracks;
	const copies = Array.from({ length: Math.max(2, times) }, () => null);
	const result = sequenceClip(tracks, trackId, element.id, copies);
	if (result.added === 0) return;
	commit(editor, result.tracks, "Repeat");
	toast.success(`The clip now plays ${times} times`);
}

let busy = false;

/**
 * Forwards, backwards, forwards… `rounds` is how many forward-and-back
 * pairs. The backwards part is encoded once and reused.
 */
export async function boomerangClip(
	editor: EditorCore,
	trackId: string,
	element: VideoElement,
	rounds: number,
): Promise<void> {
	if (busy) {
		toast.info("A boomerang is already being made");
		return;
	}
	const asset = editor.media.getAssets().find((a) => a.id === element.mediaId);
	if (!asset) {
		toast.error("The video for this clip is missing");
		return;
	}
	const span = getSourceSpanAtClipTime({ clipTime: element.duration, retime: element.retime });
	const from = (element.trimStart as number) / TICKS_PER_SECOND;
	const to = from + span / TICKS_PER_SECOND;
	busy = true;
	const controller = new AbortController();
	const toastId = toast.loading("Making the boomerang… 0%", {
		action: { label: "Cancel", onClick: () => controller.abort() },
	});
	try {
		const file = await reverseVideo({
			file: asset.file,
			start: from,
			end: to,
			signal: controller.signal,
			onProgress: (p) =>
				toast.loading(`Making the boomerang… ${Math.round(p * 100)}%`, {
					id: toastId,
					action: { label: "Cancel", onClick: () => controller.abort() },
				}),
		});
		const [processed] = await processMediaAssets({ files: [file] });
		if (!processed) throw new Error("Could not read the reversed video");
		const added = await editor.media.addMediaAsset({
			projectId: editor.project.getActive().metadata.id,
			asset: { ...processed, name: `${asset.name} (backwards)` },
		});
		if (!added) throw new Error("Could not save the reversed video");

		const backwards: Partial<VideoElement> = {
			mediaId: added.id,
			trimStart: roundMediaTime({ time: 0 }),
			trimEnd: roundMediaTime({ time: 0 }),
			sourceDuration: roundMediaTime({ time: span }),
			reversedFrom: {
				mediaId: element.mediaId,
				trimStart: element.trimStart,
				trimEnd: element.trimEnd,
				sourceDuration: element.sourceDuration,
			},
			...(element.retime?.curve
				? { retime: { ...element.retime, curve: { ...element.retime.curve, points: mirrorCurvePoints(element.retime.curve.points) } } }
				: {}),
		};
		// The latest timeline: the user may have edited while encoding.
		const tracks = editor.scenes.getActiveScene().tracks;
		const copies: Array<Partial<TimelineElement> | null> = [];
		for (let i = 0; i < Math.max(1, rounds); i++) copies.push(null, backwards as Partial<TimelineElement>);
		const result = sequenceClip(tracks, trackId, element.id, copies);
		if (result.added === 0) throw new Error("The clip was removed while encoding");
		commit(editor, result.tracks, "Boomerang");
		toast.success("Boomerang ready", { id: toastId, action: undefined });
	} catch (error) {
		if (error instanceof ReverseCancelledError) toast.info("Boomerang cancelled", { id: toastId, action: undefined });
		else
			toast.error("Couldn't make the boomerang", {
				id: toastId,
				action: undefined,
				description: error instanceof Error ? error.message : undefined,
			});
	} finally {
		busy = false;
	}
}
