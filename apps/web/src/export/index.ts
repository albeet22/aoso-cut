import type { FrameRate } from "opencut-wasm";
import { getAndroid } from "@/android/bridge";
import { saveOnAndroid } from "@/android/save";
import { EXPORT_MIME_TYPES } from "./mime-types";

export const EXPORT_QUALITY_VALUES = [
	"low",
	"medium",
	"high",
	"very_high",
] as const;

export const EXPORT_FORMAT_VALUES = ["mp4", "hevc", "webm", "gif", "mp3", "wav"] as const;

/** Formats with sound only (no picture). */
export const AUDIO_ONLY_FORMATS: readonly string[] = ["mp3", "wav"];

export type ExportFormat = (typeof EXPORT_FORMAT_VALUES)[number];
export type ExportQuality = (typeof EXPORT_QUALITY_VALUES)[number];

export interface ExportOptions {
	format: ExportFormat;
	quality: ExportQuality;
	fps?: FrameRate;
	includeAudio?: boolean;
	/** A file the user picked; the video is written straight into it. */
	writable?: WritableStream;
	/** Short side of the exported video in pixels (1080 = 1080p); null keeps the project size. */
	resolution?: number | null;
	/** Export at another frame shape than the project's (batch export). */
	canvasSize?: { width: number; height: number };
	/** How main-track pictures meet a different frame shape. */
	fit?: "fill" | "fit";
	/** Export this copy of the timeline instead of the live one (queued exports). */
	tracks?: import("@/timeline").SceneTracks;
	/** Without the background, for laying over other videos (WebM). */
	seeThrough?: boolean;
	/** Review copy: timecode and watermark burned in. */
	review?: import("./review").ReviewOptions;
	/** Project background at the time the export was queued. */
	background?: import("@/project/types").TBackground;
}

export interface ExportResult {
	success: boolean;
	buffer?: ArrayBuffer;
	error?: string;
	cancelled?: boolean;
	/** True when the video was written straight to the picked file. */
	savedToFile?: boolean;
	/** Files that couldn't be read: their parts of the video are missing or stand still. */
	unreadable?: string[];
}

export interface ExportState {
	isExporting: boolean;
	progress: number;
	result: ExportResult | null;
}

export function getExportMimeType({
	format,
}: {
	format: ExportFormat;
}): string {
	return EXPORT_MIME_TYPES[format];
}

export function getExportFileExtension({
	format,
}: {
	format: ExportFormat;
}): string {
	// H.265 video still goes in an .mp4 file.
	return format === "hevc" ? ".mp4" : `.${format}`;
}

export function downloadBuffer({
	buffer,
	filename,
	mimeType,
}: {
	buffer: ArrayBuffer;
	filename: string;
	mimeType: string;
}): void {
	// The Android app has no downloads: the file goes to the phone's gallery.
	if (getAndroid()) {
		void saveOnAndroid({ buffer, filename, mimeType });
		return;
	}
	const blob = new Blob([buffer], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const downloadLink = document.createElement("a");
	downloadLink.href = url;
	downloadLink.download = filename;
	document.body.appendChild(downloadLink);
	downloadLink.click();
	document.body.removeChild(downloadLink);
	URL.revokeObjectURL(url);
}
