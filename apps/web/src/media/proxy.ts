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
import { getAndroid } from "@/android/bridge";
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
import { isPhoneLayout } from "@/utils/phone";

const PROXY_TRIGGER_SIZE = 1400;
const FAST_TRIGGER_SIZE = 800;
/** Above this many bits per second a file is heavy to decode even at 1080p. */
const PROXY_TRIGGER_BITRATE = 25_000_000;
/** Very large files (phone footage near 4 GB) always get a proxy. */
const PROXY_TRIGGER_BYTES = 1.5 * 1024 ** 3;
/** Codecs that are slow to decode on many PCs. */
const HEAVY_CODECS = new Set(["hevc", "av1", "prores"]);
const PROXY_HEIGHT = 720;
const FAST_PROXY_HEIGHT = 540;
const PROXY_VERSION = "v1";
const QUALITY_KEY = "aoso-preview-quality";

/**
 * auto: proxies for 4K, very high bitrate, huge or hard-to-decode files.
 * fast: smaller 540p proxies for anything above 720p (weak PCs).
 * original: always decode the original files.
 */
export type PreviewQuality = "auto" | "fast" | "original";

let quality: PreviewQuality = readQuality();

function readQuality(): PreviewQuality {
	try {
		const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(QUALITY_KEY);
		if (saved === "fast" || saved === "original" || saved === "auto") return saved;
		// Phones decode less video at once: lighter preview copies by default.
		const phone = isPhoneLayout() || Boolean(getAndroid());
		return phone ? "fast" : "auto";
	} catch {
		return "auto";
	}
}

export function getPreviewQuality(): PreviewQuality {
	return quality;
}

/** Battery saver: lighter preview copies for now, without changing the saved choice. */
let saverFast = false;

/** The rule in use: the user's choice, or "fast" while the battery saver is on. */
function effectiveQuality(): PreviewQuality {
	return saverFast && quality !== "original" ? "fast" : quality;
}

export function setBatterySaverPreview(on: boolean): void {
	if (on === saverFast) return;
	saverFast = on;
	resetProxyChoices();
}

export function setPreviewQuality(next: PreviewQuality): void {
	if (next === quality) return;
	quality = next;
	try {
		localStorage.setItem(QUALITY_KEY, next);
	} catch {
		// Private mode: the choice lasts for this session.
	}
	resetProxyChoices();
}

/** Re-check every video under the new rule. */
function resetProxyChoices(): void {
	for (const [key, entry] of entries) {
		if (entry.state !== "building") entries.delete(key);
	}
	queue.length = 0;
	emit();
}

function proxyHeight(): number {
	return effectiveQuality() === "fast" ? FAST_PROXY_HEIGHT : PROXY_HEIGHT;
}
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
	const height = proxyHeight();
	return height === PROXY_HEIGHT ? `${safe}-${PROXY_VERSION}` : `${safe}-${height}p-${PROXY_VERSION}`;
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

/** Whether a video is heavy enough to need a proxy. Exported for tests. */
export function isHeavyVideo({
	width,
	height,
	bytes,
	seconds,
	codec,
	mode,
}: {
	width: number;
	height: number;
	bytes: number;
	seconds: number;
	codec: string | null;
	mode: PreviewQuality;
}): boolean {
	if (mode === "original") return false;
	const longest = Math.max(width, height);
	if (mode === "fast" && Math.min(width, height) > FAST_PROXY_HEIGHT && longest > FAST_TRIGGER_SIZE) return true;
	if (longest > PROXY_TRIGGER_SIZE) return true;
	if (bytes > PROXY_TRIGGER_BYTES && Math.min(width, height) > PROXY_HEIGHT) return true;
	if (seconds > 0 && (bytes * 8) / seconds > PROXY_TRIGGER_BITRATE && Math.min(width, height) > PROXY_HEIGHT) {
		return true;
	}
	return Boolean(codec && HEAVY_CODECS.has(codec) && Math.min(width, height) > PROXY_HEIGHT);
}

async function needsProxy(file: File): Promise<boolean> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const track = await input.getPrimaryVideoTrack();
		if (!track) return false;
		const seconds = await input.computeDuration().catch(() => 0);
		return isHeavyVideo({
			width: track.displayWidth,
			height: track.displayHeight,
			bytes: file.size,
			seconds,
			codec: track.codec ?? null,
			mode: effectiveQuality(),
		});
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
	if (disabled || quality === "original") return null;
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
				skipped.set(key, { file, name });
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

/** Videos that didn't need a proxy by their size alone (kept for reportSlowPreview). */
const skipped = new Map<string, { file: File; name: string }>();
const slowChecked = new Set<string>();

/**
 * The preview couldn't keep up while playing these videos: make proxies for
 * any of them above 720p even though their size alone didn't call for one.
 * Returns how many proxies were queued.
 */
export function reportSlowPreview(mediaIds: string[]): number {
	if (disabled || quality === "original") return 0;
	let queued = 0;
	for (const [key, item] of skipped) {
		if (slowChecked.has(key) || !mediaIds.some((id) => key.startsWith(id.replace(/[^a-zA-Z0-9_-]/g, "_")))) continue;
		slowChecked.add(key);
		void (async () => {
			const input = new Input({ source: new BlobSource(item.file), formats: ALL_FORMATS });
			try {
				const track = await input.getPrimaryVideoTrack();
				if (!track || Math.min(track.displayWidth, track.displayHeight) <= PROXY_HEIGHT) return;
				skipped.delete(key);
				entries.set(key, { state: "queued", file: null, progress: 0 });
				queue.push({ key, file: item.file, name: item.name });
				emit();
				void runQueue();
			} catch {
				// Leave it on the original.
			} finally {
				input.dispose?.();
			}
		})();
		queued++;
	}
	return queued;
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

/** The copy being made now, to be stopped when an export starts. */
let running: { conversion: Conversion; stopped: boolean } | null = null;
let held = false;

/**
 * Exports come first: a copy being made is stopped, and started again when
 * the export is over. Phones have one video encoder.
 */
export function holdProxies(on: boolean): void {
	held = on;
	if (!on) void runQueue();
	else if (running) {
		running.stopped = true;
		void running.conversion.cancel().catch(() => {});
	}
}

async function runQueue() {
	if (working) return;
	working = true;
	try {
		while (queue.length > 0 && !held) {
			const job = queue.shift();
			if (!job) break;
			await buildProxy(job);
		}
	} finally {
		working = false;
	}
}

async function buildProxy({ key, file, name }: { key: string; file: File; name: string }) {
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
	let job: typeof running = null;
	try {
		const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], {
			height: proxyHeight(),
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
				height: proxyHeight(),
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
		job = { conversion, stopped: held };
		running = job;
		if (held) throw new Error("Stopped for an export");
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
		if (job?.stopped) {
			entries.set(key, { state: "queued", file: null, progress: 0 });
			queue.unshift({ key, file, name });
		} else {
			console.warn("Could not build a preview proxy; using the original video.", error);
			entries.set(key, { state: "failed", file: null, progress: 0 });
		}
		await writable?.abort().catch(() => {});
		await dir.removeEntry(partName).catch(() => {});
	} finally {
		running = null;
		input?.dispose?.();
		emit();
	}
}

/** Starts proxies for newly imported videos so they are ready before editing. */
export function warmUpProxies(assets: Array<{ id: string; type: string; file: File; name: string }>): void {
	for (const asset of assets) {
		if (asset.type === "video") getPreviewProxy({ mediaId: asset.id, file: asset.file, name: asset.name });
	}
}

/** How many optimized copies are stored, and their total size in bytes. */
export async function getProxyStorage(): Promise<{ count: number; bytes: number }> {
	const dir = await getProxyDir();
	if (!dir) return { count: 0, bytes: 0 };
	let count = 0;
	let bytes = 0;
	for await (const [name, handle] of (dir as unknown as AsyncIterable<[string, FileSystemHandle]>)) {
		if (handle.kind !== "file" || !name.endsWith(".mp4")) continue;
		count++;
		bytes += (await (handle as FileSystemFileHandle).getFile()).size;
	}
	return { count, bytes };
}

/** Deletes stored proxies (not one that is being made); they are rebuilt when needed. */
export async function clearProxies(): Promise<number> {
	const dir = await getProxyDir();
	if (!dir) return 0;
	const busy = new Set<string>();
	for (const [key, entry] of entries) if (entry.state === "building") busy.add(key);
	const names: string[] = [];
	for await (const [name] of (dir as unknown as AsyncIterable<[string, FileSystemHandle]>)) names.push(name);
	let removed = 0;
	for (const name of names) {
		const key = name.replace(/\.(mp4|part)$/, "");
		if (busy.has(key)) continue;
		await dir.removeEntry(name).catch(() => {});
		removed++;
	}
	for (const key of [...entries.keys()]) if (!busy.has(key)) entries.delete(key);
	queue.length = 0;
	emit();
	return removed;
}
