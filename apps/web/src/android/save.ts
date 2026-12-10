// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { toast } from "sonner";
import { getAndroid } from "./bridge";

/** Bytes per piece sent to the app (as base64, about 4/3 of this). */
const PIECE = 3 * 1024 * 1024;

function toBase64(bytes: Uint8Array): string {
	let binary = "";
	for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(binary);
}

/**
 * Saves a finished file on the phone: videos and pictures go to the gallery
 * (Movies / Pictures › AOSO CUT), sounds to Music, other files to Downloads.
 * The toast offers Share for sending it on.
 */
export async function saveOnAndroid({ buffer, filename, mimeType }: { buffer: ArrayBuffer; filename: string; mimeType: string }): Promise<boolean> {
	const media = getAndroid();
	if (!media) return false;
	const id = toast.loading(`Saving ${filename}…`);
	try {
		const { name } = await media.begin({ name: filename });
		const bytes = new Uint8Array(buffer);
		for (let at = 0; at < bytes.length; at += PIECE) {
			await media.append({ name, data: toBase64(bytes.subarray(at, Math.min(bytes.length, at + PIECE))) });
			if (bytes.length > PIECE * 2) toast.loading(`Saving ${filename}… ${Math.round(((at + PIECE) / bytes.length) * 100)}%`, { id });
		}
		const { where } = await media.saveToGallery({ name, mime: mimeType });
		toast.success(`Saved ${filename}`, {
			id,
			description: where,
			duration: 10000,
			action: { label: "Share", onClick: () => void media.share({ name, mime: mimeType }).catch(() => {}) },
		});
		return true;
	} catch (error) {
		toast.error("Couldn't save on the phone", { id, description: error instanceof Error ? error.message : String(error) });
		return true;
	}
}
