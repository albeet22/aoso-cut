// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** One-click export settings for where the video is going. */
import type { ExportFormat, ExportQuality } from "@/export";

export interface PlatformPreset {
	id: string;
	name: string;
	hint: string;
	format: ExportFormat;
	quality: ExportQuality;
	/** Short side in px, or "project". */
	resolution: string;
	/** Expected frame shape. */
	aspect: { width: number; height: number };
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
	{
		id: "youtube",
		name: "YouTube",
		hint: "16:9 · 1080p · high quality",
		format: "mp4",
		quality: "high",
		resolution: "1080",
		aspect: { width: 16, height: 9 },
	},
	{
		id: "youtube-4k",
		name: "YouTube 4K",
		hint: "16:9 · 4K · very high quality",
		format: "mp4",
		quality: "very_high",
		resolution: "2160",
		aspect: { width: 16, height: 9 },
	},
	{
		id: "vertical",
		name: "TikTok / Reels / Shorts",
		hint: "9:16 · 1080×1920",
		format: "mp4",
		quality: "high",
		resolution: "1080",
		aspect: { width: 9, height: 16 },
	},
	{
		id: "instagram-post",
		name: "Instagram post",
		hint: "4:5 · 1080×1350",
		format: "mp4",
		quality: "high",
		resolution: "1080",
		aspect: { width: 4, height: 5 },
	},
	{
		id: "square",
		name: "Square",
		hint: "1:1 · 1080×1080",
		format: "mp4",
		quality: "high",
		resolution: "1080",
		aspect: { width: 1, height: 1 },
	},
	{
		id: "whatsapp",
		name: "WhatsApp",
		hint: "720p · small file",
		format: "mp4",
		quality: "medium",
		resolution: "720",
		aspect: { width: 9, height: 16 },
	},
];

/** True when the canvas already has the preset's shape (within 1%). */
export function matchesAspect(canvas: { width: number; height: number }, preset: PlatformPreset): boolean {
	const a = canvas.width / canvas.height;
	const b = preset.aspect.width / preset.aspect.height;
	return Math.abs(a - b) / b < 0.01;
}

/** Canvas size for the preset's shape, keeping the long side at least 1920. */
export function canvasForPreset(preset: PlatformPreset): { width: number; height: number } {
	const { width, height } = preset.aspect;
	const short = 1080;
	return width >= height
		? { width: Math.round((short * width) / height / 2) * 2, height: short }
		: { width: short, height: Math.round((short * height) / width / 2) * 2 };
}
