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
import { ownFontsOf, readOwnFonts, restoreOwnFonts } from "@/fonts/own-fonts";
import { getElementFontFamilies } from "@/timeline/element-utils";
import { savePicker } from "@/utils/file-pickers";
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

/** A font the person added themselves, used by the project's texts. */
export interface BackupFontEntry {
	family: string;
	weight: string;
	italic: boolean;
	fileName: string;
	mimeType: string;
	offset: number;
	size: number;
}

export interface BackupManifest {
	format: "aosocut";
	version: number;
	createdAt: string;
	/** The project with dates as ISO strings. */
	project: unknown;
	media: BackupMediaEntry[];
	/** Absent in backups made before 1.22. */
	fonts?: BackupFontEntry[];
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
	fonts = [],
	onProgress,
}: {
	sink: ByteSink;
	project: unknown;
	media: Array<Omit<BackupMediaEntry, "offset" | "size" | "mimeType"> & { file: Blob }>;
	fonts?: Array<Omit<BackupFontEntry, "offset" | "size" | "mimeType"> & { file: Blob }>;
	onProgress?: (progress: number) => void;
}): Promise<void> {
	let position = 0;
	const write = async (data: Uint8Array) => {
		await sink.write(data);
		position += data.length;
	};

	await write(ascii(HEAD_MAGIC));
	const totalBytes = [...media, ...fonts].reduce((sum, item) => sum + item.file.size, 0) || 1;
	let doneBytes = 0;

	/** Copies the item's file into the backup and says where it lies. */
	const store = async <T extends { file: Blob }>(item: T) => {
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
		return { ...rest, mimeType: file.type, offset, size: position - offset };
	};
	const entries: BackupMediaEntry[] = [];
	for (const item of media) entries.push(await store(item));
	const fontEntries: BackupFontEntry[] = [];
	for (const font of fonts) fontEntries.push(await store(font));

	const manifest: BackupManifest = {
		format: "aosocut",
		version: FORMAT_VERSION,
		createdAt: new Date().toISOString(),
		project,
		media: entries,
		...(fontEntries.length > 0 && { fonts: fontEntries }),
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

/** Where a saved backup ended up. */
export interface SavedBackup {
	/** Full path on the computer (Windows app), for "Send to phone". */
	path?: string;
	/** Saved in the phone's Downloads (Android app). */
	onPhone?: { name: string; where: string };
}

interface BackupSink {
	write: (data: Uint8Array) => Promise<void>;
	close: () => Promise<void>;
	abort: () => Promise<void>;
}

/** Android: pieces go to the app as base64 and end up in Downloads › AOSO CUT. */
async function androidSink(fileName: string): Promise<(BackupSink & { done: () => { name: string; where: string } }) | null> {
	const { getAndroid } = await import("@/android/bridge");
	const media = getAndroid();
	if (!media) return null;
	const { name } = await media.begin({ name: fileName });
	const PIECE = 3 * 1024 * 1024;
	let pending: Uint8Array[] = [];
	let size = 0;
	let where = "Downloads";
	const flush = async () => {
		if (size === 0) return;
		const bytes = new Uint8Array(size);
		let at = 0;
		for (const part of pending) {
			bytes.set(part, at);
			at += part.byteLength;
		}
		pending = [];
		size = 0;
		let binary = "";
		for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
		await media.append({ name, data: btoa(binary) });
	};
	return {
		write: async (data) => {
			pending.push(data.slice());
			size += data.byteLength;
			if (size >= PIECE) await flush();
		},
		close: async () => {
			await flush();
			where = (await media.saveToGallery({ name, mime: "application/octet-stream" })).where;
		},
		abort: async () => {
			await media.clear?.().catch(() => {});
		},
		done: () => ({ name, where }),
	};
}

/**
 * Asks where to save, then writes the project and its media there.
 * On the phone it goes straight to Downloads. Returns false when the user
 * closed the save dialog.
 */
export async function saveProjectBackup({
	projectId,
	onProgress,
}: {
	projectId: string;
	onProgress?: (progress: number) => void;
}): Promise<SavedBackup | false> {
	const loaded = await storageService.loadProject({ id: projectId });
	if (!loaded) throw new Error("Project not found");
	const { project } = loaded;
	const media = await storageService.loadAllMediaAssets({ projectId });
	await readOwnFonts();
	const fonts = ownFontsOf(project.scenes.flatMap((scene) => getElementFontFamilies({ tracks: scene.tracks })));
	const safeName =
		project.metadata.name.replace(/[<>:"/\\|?*]/g, "-").trim() || "project";
	const fileName = `${safeName}${BACKUP_EXTENSION}`;

	let sink: BackupSink;
	const result: SavedBackup = {};
	let finish: () => void = () => {};
	const phone = await androidSink(fileName);
	if (phone) {
		sink = phone;
		finish = () => {
			result.onPhone = phone.done();
		};
	} else {
		const { pickDesktopTarget } = await import("@/export/desktop-file");
		const desktop = await pickDesktopTarget(fileName, BACKUP_EXTENSION);
		if (desktop === null) return false;
		if (desktop) {
			const writer = desktop.writable.getWriter();
			sink = {
				write: (data) => writer.write({ data }),
				close: () => writer.close(),
				abort: () => writer.abort(),
			};
			result.path = desktop.path;
		} else {
			const picker = savePicker<SavePicker>();
			if (typeof picker !== "function") {
				throw new Error("Saving files isn't supported here");
			}
			let writable: FileSystemWritableFileStream;
			try {
				const handle = await picker({
					suggestedName: fileName,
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
			sink = {
				write: (data) => writable.write(data as Uint8Array<ArrayBuffer>),
				close: () => writable.close(),
				abort: () => writable.abort(),
			};
		}
	}

	try {
		await writeBackup({
			sink: { write: (data) => sink.write(data as Uint8Array) },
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
			fonts: fonts.map(({ family, weight, italic, fileName, file }) => ({ family, weight, italic, fileName, file })),
			onProgress,
		});
		await sink.close();
		finish();
		return result;
	} catch (error) {
		await sink.abort().catch(() => {});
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
		// A font that can't be kept only changes how a text looks.
		await restoreOwnFonts(
			(manifest.fonts ?? []).map(({ offset, size, mimeType, ...font }) => ({
				...font,
				file: file.slice(offset, offset + size, mimeType),
			})),
		).catch((error) => console.warn("The backup's fonts couldn't be kept:", error));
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
