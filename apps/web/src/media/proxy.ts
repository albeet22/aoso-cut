// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Preview proxies: lightweight copies of heavy videos used only for editing.
 *
 * Decoding 4K or high-bitrate footage every frame is what makes the preview
 * stutter. When the preview first needs a video whose longest side is above
 * PROXY_TRIGGER_SIZE, a 720p copy with a keyframe every half second is made
 * in the background (one at a time) and saved in the app's private storage
 * (OPFS) so it is reused next time. The preview switches to the proxy once it
 * is ready; export always reads the original file.
 */
import {
	ALL_FORMATS,
	BlobSource,
	Conversion,
	Input,
	Mp4OutputFormat,
	Output,
	StreamTarget,
	getFirstEncodableVideoCodec,
} from "mediabunny";

const PROXY_TRIGGER_SIZE = 1400;
const PROXY_HEIGHT = 720;
const PROXY_VERSION = "v1";
const PROXY_DIR = "opencut-proxies";

type ProxyState = "checking" | "queued" | "building" | "ready" | "skipped" | "failed";

interface ProxyEntry {
	state: ProxyState;
	file: File | null;
	progress: number;
}

const entries = new Map<string, ProxyEntry>();
const listeners = new Set<() => void>();
const queue: Array<{ key: string; file: File; name: string }> = [];
let version = 0;
let working = false;
let disabled = false;

function emit() {
	version++;
	for (const listener of listeners) listener();
}

export function subscribeToProxies(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function getProxyVersion(): number {
	return version;
}

/** A stable identity for a media file (proxies survive re-imports of it). */
function proxyKey(mediaId: string, file: File): string {
	const safe = `${mediaId}-${file.size}-${file.lastModified}`.replace(/[^a-zA-Z0-9_-]/g, "_");
	return `${safe}-${PROXY_VERSION}`;
}

async function getProxyDir(): Promise<FileSystemDirectoryHandle | null> {
	try {
		if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;
		const root = await navigator.storage.getDirectory();
		return await root.getDirectoryHandle(PROXY_DIR, { create: true });
	} catch {
		return null;
	}
}

async function readSavedProxy(key: string): Promise<File | null> {
	const dir = await getProxyDir();
	if (!dir) return null;
	try {
		const handle = await dir.getFileHandle(`${key}.mp4`);
		const file = await handle.getFile();
		return file.size > 0 ? file : null;
	} catch {
		return null;
	}
}

async function needsProxy(file: File): Promise<boolean> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const track = await input.getPrimaryVideoTrack();
		if (!track) return false;
		return Math.max(track.displayWidth, track.displayHeight) > PROXY_TRIGGER_SIZE;
	} finally {
		input.dispose?.();
	}
}

/**
 * The file the preview should decode for this media: the proxy when one is
 * ready, otherwise null (use the original). Starts building one if needed.
 */
export function getPreviewProxy({
	mediaId,
	file,
	name,
}: {
	mediaId: string;
	file: File;
	name: string;
}): File | null {
	if (disabled) return null;
	const key = proxyKey(mediaId, file);
	const entry = entries.get(key);
	if (entry) return entry.state === "ready" ? entry.file : null;

	entries.set(key, { state: "checking", file: null, progress: 0 });
	void (async () => {
		try {
			const saved = await readSavedProxy(key);
			if (saved) {
				entries.set(key, { state: "ready", file: saved, progress: 1 });
				emit();
				return;
			}
			if (!(await needsProxy(file))) {
				entries.set(key, { state: "skipped", file: null, progress: 0 });
				return;
			}
			entries.set(key, { state: "queued", file: null, progress: 0 });
			queue.push({ key, file, name });
			emit();
			void runQueue();
		} catch (error) {
			console.warn("Proxy check failed:", error);
			entries.set(key, { state: "skipped", file: null, progress: 0 });
		}
	})();
	return null;
}

/** Proxies being made right now, for a small status indicator. */
export function getProxyActivity(): { building: number; progress: number } {
	let building = 0;
	let progress = 0;
	for (const entry of entries.values()) {
		if (entry.state === "building" || entry.state === "queued") {
			building++;
			if (entry.state === "building") progress = entry.progress;
		}
	}
	return { building, progress };
}

async function runQueue() {
	if (working) return;
	working = true;
	try {
		while (queue.length > 0) {
			const job = queue.shift();
			if (!job) break;
			await buildProxy(job);
		}
	} finally {
		working = false;
	}
}

async function buildProxy({ key, file }: { key: string; file: File; name: string }) {
	const dir = await getProxyDir();
	if (!dir) {
		// No private storage: nowhere to keep proxies, so stop trying.
		disabled = true;
		entries.set(key, { state: "failed", file: null, progress: 0 });
		return;
	}
	entries.set(key, { state: "building", file: null, progress: 0 });
	emit();

	const partName = `${key}.part`;
	let writable: FileSystemWritableFileStream | null = null;
	let input: Input | null = null;
	try {
		const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], {
			height: PROXY_HEIGHT,
		});
		if (!codec) throw new Error("No video encoder available");

		const partHandle = await dir.getFileHandle(partName, { create: true });
		writable = await partHandle.createWritable();
		input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
		const output = new Output({
			format: new Mp4OutputFormat({ fastStart: false }),
			target: new StreamTarget(writable as unknown as WritableStream),
		});
		const conversion = await Conversion.init({
			input,
			output,
			video: {
				height: PROXY_HEIGHT,
				codec,
				bitrate: 2_500_000,
				keyFrameInterval: 0.5,
			},
			audio: { discard: true },
		});
		if (!conversion.isValid) throw new Error("Video cannot be converted");
		let lastEmit = 0;
		conversion.onProgress = (progress) => {
			const entry = entries.get(key);
			if (entry) entry.progress = progress;
			const now = performance.now();
			if (now - lastEmit > 500) {
				lastEmit = now;
				emit();
			}
		};
		await conversion.execute();
		// StreamTarget closes the writable when the output finalizes.
		writable = null;

		const finalHandle = await dir.getFileHandle(`${key}.mp4`, { create: true });
		const partFile = await partHandle.getFile();
		const out = await finalHandle.createWritable();
		await out.write(partFile);
		await out.close();
		await dir.removeEntry(partName).catch(() => {});
		const proxyFile = await finalHandle.getFile();
		entries.set(key, { state: "ready", file: proxyFile, progress: 1 });
	} catch (error) {
		console.warn("Could not build a preview proxy; using the original video.", error);
		entries.set(key, { state: "failed", file: null, progress: 0 });
		await writable?.abort().catch(() => {});
		await dir.removeEntry(partName).catch(() => {});
	} finally {
		input?.dispose?.();
		emit();
	}
}
