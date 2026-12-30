// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { toast } from "sonner";
import { getAndroid } from "./bridge";
import { openPhoneFile } from "./files";

/** Bytes between two updates of the progress. */
const STEP = 4 * 1024 * 1024;

/**
 * Saves a finished file on the phone: videos and pictures go to the gallery
 * (Movies / Pictures › AOSO CUT), sounds to Music, other files to Downloads.
 * The toast offers Share for sending it on. (Videos being exported are written
 * there directly, see export/target.ts.)
 */
export async function saveOnAndroid({ buffer, filename, mimeType }: { buffer: ArrayBuffer; filename: string; mimeType: string }): Promise<boolean> {
	if (!getAndroid()) return false;
	const id = toast.loading(`Saving ${filename}…`);
	try {
		const file = await openPhoneFile({ name: filename, mime: mimeType });
		if (!file) return false;
		const writer = file.writable.getWriter();
		const bytes = new Uint8Array(buffer);
		for (let at = 0; at < bytes.length; at += STEP) {
			await writer.write({ data: bytes.subarray(at, at + STEP), position: at });
			const share = Math.min(1, (at + STEP) / bytes.length);
			if (bytes.length > STEP * 2) toast.loading(`Saving ${filename}… ${Math.round(share * 100)}%`, { id });
		}
		await writer.close();
		const saved = file.saved();
		toast.success(`Saved ${filename}`, {
			id,
			description: saved?.where,
			duration: 10000,
			...(saved && { action: { label: "Share", onClick: saved.share } }),
		});
		return true;
	} catch (error) {
		toast.error("Couldn't save on the phone", { id, description: error instanceof Error ? error.message : String(error) });
		return true;
	}
}
