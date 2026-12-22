// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * "Remove background": a clip's photo or video goes through the cutout worker
 * and comes back as a new transparent file that takes the original's place on
 * the timeline (same timing; the original stays in Media).
 */
import { canUseGpu } from "@/auto-captions/transcribe";
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import type { ImageElement, VideoElement } from "@/timeline";
import { TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import { CUTOUT_MODELS, type CutoutSubject } from "./models";
import type { CutoutMessage, CutoutRequest } from "./worker";
import { isPhoneLayout } from "@/utils/phone";

export type CutoutProgress = { step: "download"; loaded: number; total: number } | { step: "working"; progress: number };

/** Preview-friendly size for cut videos (the longest side, in pixels). */
const VIDEO_MAX_SIZE = 1280;
const PHONE_VIDEO_MAX_SIZE = 960;

let running: { worker: Worker; stop: () => void } | null = null;

export function cancelCutout(): void {
	running?.worker.terminate();
	running?.stop();
	running = null;
}

function runWorker(request: CutoutRequest, onProgress: (progress: CutoutProgress) => void): Promise<CutoutMessage> {
	cancelCutout();
	const worker = new Worker("/workers/cutout.js", { type: "module" });
	return new Promise<CutoutMessage>((resolve, reject) => {
		running = { worker, stop: () => reject(new Error("Cancelled")) };
		worker.onerror = (event) => reject(new Error(event.message || "Background removal stopped"));
		worker.onmessage = (event: MessageEvent<CutoutMessage>) => {
			const message = event.data;
			if (message.type === "download") onProgress({ step: "download", loaded: message.loaded, total: message.total });
			else if (message.type === "working") onProgress({ step: "working", progress: message.progress });
			else if (message.type === "error") reject(new Error(message.message));
			else resolve(message);
		};
		worker.postMessage(request);
	}).finally(() => {
		worker.terminate();
		if (running?.worker === worker) running = null;
	});
}

export async function removeBackground({
	editor,
	trackId,
	element,
	subject,
	onProgress,
}: {
	editor: EditorCore;
	trackId: string;
	element: VideoElement | ImageElement;
	subject: CutoutSubject;
	onProgress: (progress: CutoutProgress) => void;
}): Promise<void> {
	const project = editor.project.getActive();
	const asset = editor.media.getAssets().find((item) => item.id === element.mediaId);
	if (!project || !asset?.file) throw new Error("The original file of this clip is missing");
	const model = CUTOUT_MODELS.find((m) => m.id === subject) ?? CUTOUT_MODELS[0];
	const device = (await canUseGpu()) ? "webgpu" : "wasm";
	const base = asset.name.replace(/\.[^.]+$/, "");

	let file: File;
	let patch: Record<string, unknown> = {};
	if (element.type === "image") {
		const result = await runWorker({ type: "image", file: asset.file, model, device }, onProgress);
		if (result.type !== "image") throw new Error("No picture came back");
		file = new File([result.png], `${base} (cutout).png`, { type: "image/png" });
	} else {
		// Only the part of the video that is used on the timeline.
		const sourceSeconds = asset.duration ?? element.duration / TICKS_PER_SECOND;
		const start = Math.max(0, element.trimStart / TICKS_PER_SECOND);
		const end = Math.max(start + 0.1, sourceSeconds - element.trimEnd / TICKS_PER_SECOND);
		const phone = isPhoneLayout();
		const result = await runWorker(
			{
				type: "video",
				file: asset.file,
				model,
				device,
				start,
				end,
				maxSize: phone ? PHONE_VIDEO_MAX_SIZE : VIDEO_MAX_SIZE,
				inputSize: device === "webgpu" ? model.inputSize : model.videoInputSize,
				every: device === "webgpu" ? 1 : 2,
			},
			onProgress,
		);
		if (result.type !== "video") throw new Error("No video came back");
		file = new File([result.data], `${base} (cutout).webm`, { type: "video/webm" });
		patch = { trimStart: 0 as MediaTime, trimEnd: 0 as MediaTime, sourceDuration: undefined };
		if (!result.hasAudio) console.warn("Cutout: the video came back without sound");
	}

	const [processed] = await processMediaAssets({ files: [file] });
	if (!processed) throw new Error("The new file couldn't be read");
	const saved = await editor.media.addMediaAsset({ projectId: project.metadata.id, asset: processed });
	if (!saved) throw new Error("The new file couldn't be saved");
	editor.timeline.updateElements({
		updates: [{ trackId, elementId: element.id, patch: { ...patch, mediaId: saved.id } as Partial<VideoElement> }],
	});
}
