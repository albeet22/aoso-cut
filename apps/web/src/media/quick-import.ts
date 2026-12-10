// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import { showMediaUploadToast } from "@/media/upload-toast";
import { DEFAULT_NEW_ELEMENT_DURATION } from "@/timeline/creation";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { type MediaTime, mediaTimeFromSeconds, roundMediaTime } from "@/wasm";

/**
 * Imports picked files into the project and puts them on the timeline:
 * videos and photos one after another at the end of the main track, sounds
 * on their own track starting at `audioAt` (the playhead, by default).
 */
export async function importFilesToTimeline({
	editor,
	files,
	audioAt,
	beforeInsert,
}: {
	editor: EditorCore;
	files: File[];
	audioAt?: MediaTime;
	beforeInsert?: () => void;
}): Promise<void> {
	const project = editor.project.getActive();
	if (!project || files.length === 0) return;
	await showMediaUploadToast({
		filesCount: files.length,
		promise: async () => {
			const processed = await processMediaAssets({ files, onProgress: () => {} });
			const added: MediaAsset[] = [];
			for (const asset of processed) {
				const saved = await editor.media.addMediaAsset({ projectId: project.metadata.id, asset });
				if (saved) added.push(saved);
			}
			beforeInsert?.();
			let audioStart = (audioAt ?? editor.playback.getCurrentTime()) as number;
			for (const asset of added) {
				if (asset.type === "audio") {
					placeOnTimeline(editor, asset, audioStart);
					audioStart += asset.duration != null ? (mediaTimeFromSeconds({ seconds: asset.duration }) as number) : 0;
				} else placeOnTimeline(editor, asset);
			}
			return { uploadedCount: processed.length, assetNames: processed.map((asset) => asset.name) };
		},
	});
}

function placeOnTimeline(editor: EditorCore, asset: MediaAsset, audioStart?: number) {
	const duration = asset.duration != null ? mediaTimeFromSeconds({ seconds: asset.duration }) : DEFAULT_NEW_ELEMENT_DURATION;
	const main = editor.scenes.getActiveScene().tracks.main;
	const isAudio = asset.type === "audio";
	const mainEnd = main.elements.reduce((end, el) => Math.max(end, (el.startTime as number) + (el.duration as number)), 0);
	const element = buildElementFromMedia({
		mediaId: asset.id,
		mediaType: asset.type,
		name: asset.name,
		duration,
		startTime: roundMediaTime({ time: isAudio ? (audioStart ?? 0) : mainEnd }),
	});
	editor.timeline.insertElement({
		element,
		placement: isAudio ? { mode: "auto" } : { mode: "explicit", trackId: main.id },
	});
}
