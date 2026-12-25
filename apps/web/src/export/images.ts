// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Still pictures out of the project: the frame under the playhead, or every Nth frame. */
import { folderPicker, savePicker } from "@/utils/file-pickers";
import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { downloadBuffer } from "@/export";
import { TICKS_PER_SECOND } from "@/wasm";
import { makeZip } from "./zip";

export type ImageFormat = "png" | "jpeg";

const EXT: Record<ImageFormat, string> = { png: ".png", jpeg: ".jpg" };
const MIME: Record<ImageFormat, string> = { png: "image/png", jpeg: "image/jpeg" };
/** Without a folder to write into, frames are zipped in memory; keep that bounded. */
const ZIP_LIMIT = 900;

function safeName(name: string): string {
	return name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "AOSO CUT";
}

function canvasBlob(canvas: HTMLCanvasElement, format: ImageFormat): Promise<Blob> {
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the picture"))),
			MIME[format],
			format === "jpeg" ? 0.92 : undefined,
		),
	);
}

/** Playhead time for file names, e.g. 12s50. */
function stamp(ticks: number): string {
	return (ticks / TICKS_PER_SECOND).toFixed(2).replace(".", "s");
}

type FileHandle = { createWritable: () => Promise<WritableStream & { write?: unknown }> };
type Picker = (options: unknown) => Promise<FileHandle>;
type DirPicker = (options?: unknown) => Promise<{
	getFileHandle: (name: string, options: { create: boolean }) => Promise<FileHandle>;
}>;

async function writeBlob(handle: FileHandle, blob: Blob): Promise<void> {
	const writable = (await handle.createWritable()) as unknown as {
		write: (data: Blob) => Promise<void>;
		close: () => Promise<void>;
	};
	await writable.write(blob);
	await writable.close();
}

/** Saves the frame under the playhead. */
export async function saveCurrentFrame(editor: EditorCore, format: ImageFormat, seeThrough = false): Promise<void> {
	const time = editor.playback.getCurrentTime();
	const canvas = await editor.renderer.renderFrame({ time, seeThrough });
	if (!canvas) {
		toast.info("Add something to the timeline first");
		return;
	}
	const blob = await canvasBlob(canvas, format);
	const filename = `${safeName(editor.project.getActive().metadata.name)} ${stamp(time)}${EXT[format]}`;
	const picker = savePicker<Picker>();
	try {
		if (typeof picker === "function") {
			const handle = await picker({
				suggestedName: filename,
				types: [{ description: format.toUpperCase(), accept: { [MIME[format]]: [EXT[format]] } }],
			});
			await writeBlob(handle, blob);
		} else {
			downloadBuffer({ buffer: await blob.arrayBuffer(), filename, mimeType: MIME[format] });
		}
		toast.success("Frame saved", { description: filename });
	} catch (error) {
		if (error instanceof DOMException && error.name === "AbortError") return;
		toast.error("Couldn't save the frame", { description: error instanceof Error ? error.message : undefined });
	}
}

/** Timeline times (ticks) of the frames to export, `perSecond` a second. */
export function sequenceTimes(durationTicks: number, perSecond: number): number[] {
	const step = TICKS_PER_SECOND / Math.max(0.01, perSecond);
	const times: number[] = [];
	for (let t = 0; t < durationTicks - 1; t += step) times.push(Math.round(t));
	return times;
}

/** Every frame (or N a second) as numbered pictures in a folder, or in a ZIP. */
export async function exportImageSequence(
	editor: EditorCore,
	{ perSecond, format, seeThrough = false }: { perSecond: number; format: ImageFormat; seeThrough?: boolean },
): Promise<void> {
	const duration = editor.timeline.getTotalDuration();
	if (duration === 0) {
		toast.info("Add something to the timeline first");
		return;
	}
	const name = safeName(editor.project.getActive().metadata.name);
	const times = sequenceTimes(duration, perSecond);
	const dirPicker = folderPicker<DirPicker>();
	let folder: Awaited<ReturnType<DirPicker>> | null = null;
	if (typeof dirPicker === "function") {
		try {
			folder = await dirPicker({ mode: "readwrite", id: "aoso-image-sequence" });
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") return;
			folder = null;
		}
	}
	if (!folder && times.length > ZIP_LIMIT) {
		toast.error("Too many pictures for one ZIP", {
			description: `That is ${times.length} pictures. Choose fewer per second (up to ${ZIP_LIMIT}).`,
		});
		return;
	}

	let cancelled = false;
	const toastId = toast.loading(`Saving pictures… 0/${times.length}`, {
		action: { label: "Cancel", onClick: () => (cancelled = true) },
		duration: Number.POSITIVE_INFINITY,
	});
	const files: Array<{ name: string; data: Uint8Array }> = [];
	const digits = Math.max(5, String(times.length).length);
	try {
		const count = await editor.renderer.renderFrames({
			times,
			seeThrough,
			isCancelled: () => cancelled,
			onFrame: async (canvas, index) => {
				const blob = await canvasBlob(canvas, format);
				const file = `${name}_${String(index + 1).padStart(digits, "0")}${EXT[format]}`;
				if (folder) await writeBlob(await folder.getFileHandle(file, { create: true }), blob);
				else files.push({ name: file, data: new Uint8Array(await blob.arrayBuffer()) });
				if (index % 3 === 0 || index === times.length - 1) {
					toast.loading(`Saving pictures… ${index + 1}/${times.length}`, {
						id: toastId,
						action: { label: "Cancel", onClick: () => (cancelled = true) },
						duration: Number.POSITIVE_INFINITY,
					});
				}
			},
		});
		if (cancelled) {
			toast.info("Stopped", { id: toastId, action: undefined, duration: 4000, description: `${count} pictures saved` });
			return;
		}
		if (!folder) {
			const zip = makeZip(files);
			downloadBuffer({ buffer: zip.buffer as ArrayBuffer, filename: `${name} pictures.zip`, mimeType: "application/zip" });
		}
		toast.success(`${count} pictures saved`, {
			id: toastId,
			action: undefined,
			duration: 5000,
			description: folder ? "In the folder you picked." : `${name} pictures.zip`,
		});
	} catch (error) {
		toast.error("Couldn't save the pictures", {
			id: toastId,
			action: undefined,
			duration: 6000,
			description: error instanceof Error ? error.message : undefined,
		});
	}
}
