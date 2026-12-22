// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, mock, test } from "bun:test";

mock.module("@/services/storage/service", () => ({ storageService: {} }));
const { decodeTrailer, encodeTrailer, readBackupManifest, writeBackup } = await import(
	"@/project/backup"
);

async function buildBackup() {
	const chunks: Uint8Array<ArrayBuffer>[] = [];
	const video = new Blob([new Uint8Array(300_000).map((_, i) => i % 251)], { type: "video/mp4" });
	const image = new Blob(["<svg/>"], { type: "image/svg+xml" });
	await writeBackup({
		sink: { write: async (data) => void chunks.push(new Uint8Array(data)) },
		project: { metadata: { name: "Trip", createdAt: "2026-01-01T00:00:00.000Z" }, scenes: [] },
		media: [
			{ id: "v1", name: "clip.mp4", type: "video", lastModified: 1, duration: 4, file: video },
			{ id: "i1", name: "logo.svg", type: "image", lastModified: 2, file: image },
		],
	});
	return { file: new Blob(chunks), video, image };
}

describe("project backup", () => {
	test("trailer round-trips and rejects other files", () => {
		const bytes = encodeTrailer({ manifestOffset: 5_000_000_000, manifestLength: 1234 });
		expect(decodeTrailer(bytes)).toEqual({ manifestOffset: 5_000_000_000, manifestLength: 1234 });
		expect(decodeTrailer(new Uint8Array(24))).toBeNull();
	});

	test("media and project come back byte for byte", async () => {
		const { file, video, image } = await buildBackup();
		const manifest = await readBackupManifest(file);
		expect((manifest.project as { metadata: { name: string } }).metadata.name).toBe("Trip");
		expect(manifest.media.map((m) => m.id)).toEqual(["v1", "i1"]);
		const [v, i] = manifest.media;
		const vBytes = new Uint8Array(await file.slice(v.offset, v.offset + v.size).arrayBuffer());
		expect(vBytes).toEqual(new Uint8Array(await video.arrayBuffer()));
		expect(await file.slice(i.offset, i.offset + i.size).text()).toBe(await image.text());
		expect(v.mimeType).toBe("video/mp4");
	});

	test("the person's own fonts travel with the project", async () => {
		const chunks: Uint8Array<ArrayBuffer>[] = [];
		const font = new Blob([new Uint8Array(5000).map((_, i) => i % 13)], { type: "font/ttf" });
		await writeBackup({
			sink: { write: async (data) => void chunks.push(new Uint8Array(data)) },
			project: { metadata: { name: "Trip" }, scenes: [] },
			media: [],
			fonts: [{ family: "Waha", weight: "700", italic: false, fileName: "Waha-Bold.ttf", file: font }],
		});
		const file = new Blob(chunks);
		const manifest = await readBackupManifest(file);
		const [entry] = manifest.fonts ?? [];
		expect(entry).toMatchObject({ family: "Waha", weight: "700", italic: false, fileName: "Waha-Bold.ttf", mimeType: "font/ttf" });
		expect(new Uint8Array(await file.slice(entry.offset, entry.offset + entry.size).arrayBuffer())).toEqual(new Uint8Array(await font.arrayBuffer()));
		// Backups without fonts look as they always did.
		expect((await readBackupManifest((await buildBackup()).file)).fonts).toBeUndefined();
	});

	test("a file that is not a backup is refused", async () => {
		await expect(readBackupManifest(new Blob(["hello world, not a backup at all"]))).rejects.toThrow(
			"not an AOSO CUT backup",
		);
	});
});
