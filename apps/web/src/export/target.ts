// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Where an export is written while it is made, so a long video never has to
 * fit in memory: in the Windows app the file chosen in its save window, on a
 * phone the gallery (both can share it afterwards), in a browser the file
 * chosen in its own picker.
 */
import { openPhoneFile } from "@/android/files";
import { getDesktop } from "@/desktop/bridge";
import { savePicker } from "@/utils/file-pickers";

export interface SaveTarget {
	/** On a computer. */
	path?: string;
	name: string;
	writable: WritableStream;
	/** On a phone: bytes there is still room for (below 0 when unknown). */
	free?: number;
	/** On a phone, after it is written: where it is and how to send it on. */
	saved?: () => { where: string; share: () => void } | null;
}

type SavePicker = (options: unknown) => Promise<{ name?: string; createWritable: () => Promise<WritableStream> }>;

/** A "cancel" sooner than this means the browser's picker never showed. */
const NEVER_SHOWN_MS = 500;

/**
 * Asks where to save. Null when cancelled; undefined when nothing can be
 * written while it is made: the video is then handed over whole at the end.
 */
export async function pickTarget(file: { name: string; extension: string; mime: string }): Promise<SaveTarget | null | undefined> {
	const inApp = await pickAppTarget(file);
	if (inApp !== undefined) return inApp;
	const picker = savePicker<SavePicker>();
	if (typeof picker !== "function") return undefined;
	const { name, extension, mime } = file;
	const askedAt = performance.now();
	try {
		const handle = await picker({
			suggestedName: name,
			types: [{ description: `${extension.replace(/^\./, "").toUpperCase()} file`, accept: { [mime]: [extension] } }],
		});
		return { name: handle.name ?? name, writable: await handle.createWritable() };
	} catch (error) {
		if (error instanceof DOMException && error.name === "AbortError" && performance.now() - askedAt > NEVER_SHOWN_MS) return null;
		console.warn("The browser's save window can't be used, downloading instead:", error);
		return undefined;
	}
}

/** The same in the Windows and Android apps only; undefined elsewhere. */
export async function pickAppTarget({
	name,
	extension,
	mime,
}: {
	name: string;
	extension: string;
	mime: string;
}): Promise<SaveTarget | null | undefined> {
	const onPhone = await openPhoneFile({ name, mime });
	if (onPhone) return onPhone;
	const files = getDesktop()?.files;
	if (!files) return undefined;
	const picked = await files.saveDialog(name, extension.replace(/^\./, ""));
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
	return { path: picked.path, name: picked.name ?? name, writable: writable as WritableStream };
}
