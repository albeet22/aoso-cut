// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * In the Windows app, exports are written through the app (not the browser's
 * file picker), so we know where the file went and can offer to share it.
 */
import { getDesktop } from "@/desktop/bridge";

export interface DesktopTarget {
	path: string;
	name: string;
	writable: WritableStream;
}

/** Asks where to save. Null when cancelled; undefined when the app can't do this (use the browser picker). */
export async function pickDesktopTarget(suggestedName: string, extension: string): Promise<DesktopTarget | null | undefined> {
	const files = getDesktop()?.files;
	if (!files) return undefined;
	const picked = await files.saveDialog(suggestedName, extension.replace(/^\./, ""));
	if (!picked.ok || !picked.path) return picked.cancelled ? null : undefined;
	const opened = await files.open(picked.path);
	if (!opened.ok || !opened.id) return undefined;
	const id = opened.id;
	let position = 0;
	const writable = new WritableStream<{ type?: string; data: Uint8Array; position?: number }>({
		async write(chunk) {
			const at = typeof chunk.position === "number" ? chunk.position : position;
			const result = await files.write(id, at, chunk.data);
			if (!result.ok) throw new Error(result.error ?? "Couldn't write the file");
			position = at + chunk.data.byteLength;
		},
		async close() {
			await files.close(id, true);
		},
		async abort() {
			await files.close(id, false);
		},
	});
	return { path: picked.path, name: picked.name ?? suggestedName, writable: writable as WritableStream };
}
