// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Making and splitting compound clips (see ./tracks.ts). */
import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { BatchCommand, InsertElementCommand } from "@/commands";
import { TracksSnapshotCommand } from "@/commands/timeline";
import type { Command } from "@/commands/base-command";
import type { CreateTimelineElement, TimelineElement, VideoElement } from "@/timeline";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { processMediaAssets } from "@/media/processing";
import { createTimelineAudioBuffer } from "@/media/audio";
import { buildScene } from "@/services/renderer/scene-builder";
import { SceneExporter } from "@/services/renderer/scene-exporter";
import { generateUUID } from "@/utils/id";
import { TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import {
	collectItems,
	type CompoundInfo,
	compoundProblem,
	replaceWithCompound,
	restoreCompound,
	selectionRange,
	tracksForRender,
} from "./tracks";

let counter = 0;

async function renderToFile({
	editor,
	tracks,
	seconds,
	name,
	onProgress,
}: {
	editor: EditorCore;
	tracks: ReturnType<typeof tracksForRender>;
	seconds: number;
	name: string;
	onProgress: (p: number) => void;
}): Promise<File> {
	const project = editor.project.getActive();
	const mediaAssets = editor.media.getAssets();
	const duration = Math.round(seconds * TICKS_PER_SECOND);
	const audioBuffer = await createTimelineAudioBuffer({ tracks, mediaAssets, duration });
	const scene = buildScene({
		tracks,
		mediaAssets,
		duration,
		canvasSize: project.settings.canvasSize,
		background: project.settings.background,
	});
	// Rendered straight into the app's private storage, then imported.
	const root = await navigator.storage.getDirectory();
	const dir = await root.getDirectoryHandle("aoso-compounds", { create: true });
	const handle = await dir.getFileHandle(`${generateUUID()}.mp4`, { create: true });
	const writable = (await handle.createWritable()) as unknown as WritableStream;
	const exporter = new SceneExporter({
		width: project.settings.canvasSize.width,
		height: project.settings.canvasSize.height,
		fps: project.settings.fps,
		format: "mp4",
		quality: "very_high",
		shouldIncludeAudio: Boolean(audioBuffer),
		audioBuffer: audioBuffer ?? undefined,
		writable,
	});
	exporter.on("progress", onProgress);
	const ok = await exporter.export({ rootNode: scene });
	if (!ok) throw new Error("Rendering failed");
	const file = await handle.getFile();
	const copy = new File([await file.arrayBuffer()], name, { type: "video/mp4" });
	await dir.removeEntry(handle.name).catch(() => {});
	return copy;
}

/** Renders the selected clips into one clip on the main track. */
export async function createCompound(editor: EditorCore): Promise<void> {
	const before = editor.scenes.getActiveScene().tracks;
	const selection = editor.selection.getSelectedElements();
	const problem = compoundProblem(before, selection);
	if (problem) {
		toast.info("Can't combine these clips", { description: problem });
		return;
	}
	const range = selectionRange(before, selection);
	if (!range) return;
	const seconds = (range.end - range.start) / TICKS_PER_SECOND;
	counter++;
	const name = `Compound ${counter}.mp4`;
	const toastId = toast.loading("Combining clips… 0%");
	if (editor.playback.getIsPlaying()) editor.playback.pause();
	try {
		const file = await renderToFile({
			editor,
			tracks: tracksForRender(before, selection, range.start),
			seconds,
			name,
			onProgress: (p) => toast.loading(`Combining clips… ${Math.round(p * 100)}%`, { id: toastId }),
		});
		const [processed] = await processMediaAssets({ files: [file] });
		if (!processed) throw new Error("Could not read the combined clip");
		const asset = await editor.media.addMediaAsset({
			projectId: editor.project.getActive().metadata.id,
			asset: { ...processed, duration: processed.duration ?? seconds },
		});
		if (!asset) throw new Error("Could not save the combined clip");

		// The timeline may have changed while rendering; use the latest state.
		const current = editor.scenes.getActiveScene().tracks;
		if (compoundProblem(current, selection)) throw new Error("The clips changed while combining");
		const info: CompoundInfo = { originStart: range.start, items: collectItems(current, selection) };
		const compound = {
			...buildElementFromMedia({
				mediaId: asset.id,
				mediaType: "video",
				name: name.replace(/\.mp4$/, ""),
				duration: (range.end - range.start) as MediaTime,
				startTime: range.start as MediaTime,
			}),
			id: generateUUID(),
			compound: info,
		} as VideoElement;
		editor.command.execute({
			command: new TracksSnapshotCommand({
				before: current,
				after: replaceWithCompound(current, selection, compound),
			}),
		});
		editor.selection.setSelectedElements({
			elements: [{ trackId: current.main.id, elementId: compound.id }],
		});
		toast.success(`${info.items.length} clips combined`, {
			id: toastId,
			description: "Select it and press “Split compound” to edit the originals again.",
		});
	} catch (error) {
		toast.error("Couldn't combine the clips", {
			id: toastId,
			description: error instanceof Error ? error.message : undefined,
		});
	}
}

export function isCompound(element: TimelineElement | null | undefined): element is VideoElement & { compound: CompoundInfo } {
	return Boolean(element && element.type === "video" && (element as VideoElement).compound?.items.length);
}

/** Puts a compound clip's original clips back. */
export function splitCompound(editor: EditorCore, element: VideoElement & { compound: CompoundInfo }): void {
	const before = editor.scenes.getActiveScene().tracks;
	const { tracks, leftovers } = restoreCompound(before, element);
	const commands: Command[] = [new TracksSnapshotCommand({ before, after: tracks })];
	for (const leftover of leftovers) {
		const { id: _id, ...rest } = leftover;
		commands.push(
			new InsertElementCommand({ element: rest as CreateTimelineElement, placement: { mode: "auto" } }),
		);
	}
	editor.command.execute({ command: new BatchCommand(commands) });
	toast.success(`${element.compound.items.length} clips restored`);
}

