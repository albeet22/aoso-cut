// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Project backups: one `.aosocut` file holding a project and all its media.
 *
 * Layout (little endian):
 *   "AOSOCUT1"                       8 bytes
 *   media file bytes, one after another
 *   manifest JSON (UTF-8)
 *   manifest offset (uint64), manifest length (uint64), "AOSOEND1"
 *
 * Media is streamed in and out, and the manifest sits at the end, so a backup
 * of a 4GB video never has to fit in memory.
 */
import { storageService } from "@/services/storage/service";
import type { TProject } from "@/project/types";
import type { MediaType } from "@/media/types";
import { generateUUID } from "@/utils/id";

export const BACKUP_EXTENSION = ".aosocut";
const HEAD_MAGIC = "AOSOCUT1";
const TAIL_MAGIC = "AOSOEND1";
const TRAILER_BYTES = 8 + 8 + 8;
const FORMAT_VERSION = 1;

export interface BackupMediaEntry {
	id: string;
	name: string;
	type: MediaType;
	mimeType: string;
	lastModified: number;
	offset: number;
	size: number;
	width?: number;
	height?: number;
	duration?: number;
	thumbnailUrl?: string;
	ephemeral?: boolean;
}

export interface BackupManifest {
	format: "aosocut";
	version: number;
	createdAt: string;
	/** The project with dates as ISO strings. */
	project: unknown;
	media: BackupMediaEntry[];
}

interface ByteSink {
	write(data: Uint8Array): Promise<void>;
}

function ascii(text: string): Uint8Array {
	return new TextEncoder().encode(text);
}

/** Trailer bytes that point at the manifest. Exported for tests. */
export function encodeTrailer({
	manifestOffset,
	manifestLength,
}: {
	manifestOffset: number;
	manifestLength: number;
}): Uint8Array {
	const bytes = new Uint8Array(TRAILER_BYTES);
	const view = new DataView(bytes.buffer);
	view.setBigUint64(0, BigInt(manifestOffset), true);
	view.setBigUint64(8, BigInt(manifestLength), true);
	bytes.set(ascii(TAIL_MAGIC), 16);
	return bytes;
}

/** Reads the trailer; null when the bytes aren't an AOSO CUT backup. */
export function decodeTrailer(
	bytes: Uint8Array,
): { manifestOffset: number; manifestLength: number } | null {
	if (bytes.length !== TRAILER_BYTES) return null;
	const magic = new TextDecoder().decode(bytes.subarray(16));
	if (magic !== TAIL_MAGIC) return null;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	return {
		manifestOffset: Number(view.getBigUint64(0, true)),
		manifestLength: Number(view.getBigUint64(8, true)),
	};
}

/**
 * Writes a backup of `project` and `media` into `sink`. Works on any byte
 * sink so it can be tested without a real file.
 */
export async function writeBackup({
	sink,
	project,
	media,
	onProgress,
}: {
	sink: ByteSink;
	project: unknown;
	media: Array<Omit<BackupMediaEntry, "offset" | "size" | "mimeType"> & { file: Blob }>;
	onProgress?: (progress: number) => void;
}): Promise<void> {
	let position = 0;
	const write = async (data: Uint8Array) => {
		await sink.write(data);
		position += data.length;
	};

	await write(ascii(HEAD_MAGIC));
	const totalBytes = media.reduce((sum, item) => sum + item.file.size, 0) || 1;
	let doneBytes = 0;

	const entries: BackupMediaEntry[] = [];
	for (const item of media) {
		const offset = position;
		const reader = item.file.stream().getReader();
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			await write(value);
			doneBytes += value.length;
			onProgress?.(Math.min(0.99, doneBytes / totalBytes));
		}
		const { file, ...rest } = item;
		entries.push({
			...rest,
			mimeType: file.type,
			offset,
			size: position - offset,
		});
	}

	const manifest: BackupManifest = {
		format: "aosocut",
		version: FORMAT_VERSION,
		createdAt: new Date().toISOString(),
		project,
		media: entries,
	};
	const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
	const manifestOffset = position;
	await write(manifestBytes);
	await write(
		encodeTrailer({ manifestOffset, manifestLength: manifestBytes.length }),
	);
	onProgress?.(1);
}

/** Reads the manifest of a backup file. */
export async function readBackupManifest(file: Blob): Promise<BackupManifest> {
	if (file.size < HEAD_MAGIC.length + TRAILER_BYTES) {
		throw new Error("This file is not an AOSO CUT backup");
	}
	const head = new TextDecoder().decode(
		new Uint8Array(await file.slice(0, HEAD_MAGIC.length).arrayBuffer()),
	);
	const trailer = decodeTrailer(
		new Uint8Array(await file.slice(file.size - TRAILER_BYTES).arrayBuffer()),
	);
	if (head !== HEAD_MAGIC || !trailer) {
		throw new Error("This file is not an AOSO CUT backup");
	}
	const text = await file
		.slice(trailer.manifestOffset, trailer.manifestOffset + trailer.manifestLength)
		.text();
	const manifest = JSON.parse(text) as BackupManifest;
	if (manifest.format !== "aosocut") {
		throw new Error("This file is not an AOSO CUT backup");
	}
	if (manifest.version > FORMAT_VERSION) {
		throw new Error("This backup was made by a newer version of AOSO CUT");
	}
	return manifest;
}

function serializeProject(project: TProject): unknown {
	// Audio buffers are rebuilt from the media files on load.
	return JSON.parse(
		JSON.stringify(project, (key, value) => (key === "buffer" ? undefined : value)),
	);
}

function reviveProject(raw: unknown, id: string, name: string): TProject {
	const project = raw as TProject & {
		metadata: { createdAt: string; updatedAt: string };
		scenes: Array<{ createdAt: string; updatedAt: string }>;
	};
	return {
		...project,
		metadata: {
			...project.metadata,
			id,
			name,
			createdAt: new Date(project.metadata.createdAt),
			updatedAt: new Date(),
		},
		scenes: project.scenes.map((scene) => ({
			...scene,
			createdAt: new Date(scene.createdAt),
			updatedAt: new Date(scene.updatedAt),
		})),
	} as TProject;
}

type SavePicker = (options: unknown) => Promise<{
	createWritable: () => Promise<FileSystemWritableFileStream>;
}>;

/**
 * Asks where to save, then writes the project and its media there.
 * Returns false when the user closed the save dialog.
 */
export async function saveProjectBackup({
	projectId,
	onProgress,
}: {
	projectId: string;
	onProgress?: (progress: number) => void;
}): Promise<boolean> {
	const loaded = await storageService.loadProject({ id: projectId });
	if (!loaded) throw new Error("Project not found");
	const { project } = loaded;
	const media = await storageService.loadAllMediaAssets({ projectId });

	const picker = (window as unknown as { showSaveFilePicker?: SavePicker })
		.showSaveFilePicker;
	if (typeof picker !== "function") {
		throw new Error("Saving files isn't supported here");
	}
	const safeName =
		project.metadata.name.replace(/[<>:"/\\|?*]/g, "-").trim() || "project";
	let writable: FileSystemWritableFileStream;
	try {
		const handle = await picker({
			suggestedName: `${safeName}${BACKUP_EXTENSION}`,
			types: [
				{
					description: "AOSO CUT project",
					accept: { "application/octet-stream": [BACKUP_EXTENSION] },
				},
			],
		});
		writable = await handle.createWritable();
	} catch (error) {
		if (error instanceof DOMException && error.name === "AbortError") return false;
		throw error;
	}

	try {
		await writeBackup({
			sink: { write: (data) => writable.write(data as Uint8Array<ArrayBuffer>) },
			project: serializeProject(project),
			media: media.map((item) => ({
				id: item.id,
				name: item.name,
				type: item.type,
				lastModified: item.file.lastModified,
				width: item.width,
				height: item.height,
				duration: item.duration,
				thumbnailUrl: item.thumbnailUrl,
				ephemeral: item.ephemeral,
				file: item.file,
			})),
			onProgress,
		});
		await writable.close();
		return true;
	} catch (error) {
		await writable.abort().catch(() => {});
		throw error;
	}
}

/**
 * Restores a backup as a new project (existing projects are never replaced).
 * Returns the new project's id.
 */
export async function restoreProjectBackup({
	file,
	existingNames,
	onProgress,
}: {
	file: File;
	existingNames: string[];
	onProgress?: (progress: number) => void;
}): Promise<string> {
	const manifest = await readBackupManifest(file);
	const projectId = generateUUID();
	const original = (manifest.project as { metadata?: { name?: string } }).metadata
		?.name;
	const baseName = original?.trim() || "Restored project";
	const name = existingNames.includes(baseName)
		? `${baseName} (restored)`
		: baseName;

	const totalBytes = manifest.media.reduce((sum, item) => sum + item.size, 0) || 1;
	let doneBytes = 0;
	try {
		for (const entry of manifest.media) {
			const blob = file.slice(entry.offset, entry.offset + entry.size, entry.mimeType);
			const mediaFile = new File([blob], entry.name, {
				type: entry.mimeType,
				lastModified: entry.lastModified,
			});
			await storageService.saveMediaAsset({
				projectId,
				mediaAsset: {
					id: entry.id,
					name: entry.name,
					type: entry.type,
					file: mediaFile,
					width: entry.width,
					height: entry.height,
					duration: entry.duration,
					thumbnailUrl: entry.thumbnailUrl,
					ephemeral: entry.ephemeral,
				},
			});
			doneBytes += entry.size;
			onProgress?.(Math.min(0.99, doneBytes / totalBytes));
		}
		await storageService.saveProject({
			project: reviveProject(manifest.project, projectId, name),
		});
	} catch (error) {
		await storageService.deleteProjectMedia({ projectId }).catch(() => {});
		throw error;
	}
	onProgress?.(1);
	return projectId;
}
