// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Burned-in timecode for review copies (HH:MM:SS:FF of the whole timeline). */
import type { ParamValues } from "@/params";
import { GRAPHIC_TIMELINE_TIME_PARAM, type GraphicDefinition } from "../types";

export function formatTimecode(seconds: number, fps: number): string {
	const rate = Math.max(1, Math.round(fps));
	const totalFrames = Math.max(0, Math.floor(seconds * rate + 1e-6));
	const frames = totalFrames % rate;
	const total = Math.floor(totalFrames / rate);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}:${pad(frames)}`;
}

const num = (params: ParamValues, key: string, fallback: number) => {
	const v = Number(params[key]);
	return Number.isFinite(v) ? v : fallback;
};

export const timecodeGraphic: GraphicDefinition = {
	id: "timecode",
	name: "Timecode",
	keywords: ["timecode", "review"],
	animated: true,
	hidden: true,
	params: [{ key: "fps", label: "Frame rate", type: "number", default: 30, min: 1, max: 120, step: 1, hidden: true }],
	render({ ctx, params, width, height }) {
		const t = params[GRAPHIC_TIMELINE_TIME_PARAM];
		const text = formatTimecode(typeof t === "number" ? t : 0, num(params, "fps", 30));
		// Fit the whole HH:MM:SS:FF across the graphic's width.
		ctx.font = `700 100px "Consolas", "Courier New", monospace`;
		const size = Math.min(height * 0.42, ((width * 0.86) / Math.max(1, ctx.measureText(text).width)) * 100);
		ctx.font = `700 ${Math.round(size)}px "Consolas", "Courier New", monospace`;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		if ("direction" in ctx) (ctx as { direction: string }).direction = "ltr";
		const w = Math.min(width, ctx.measureText(text).width + size * 0.8);
		ctx.fillStyle = "rgba(0,0,0,0.65)";
		ctx.beginPath();
		ctx.roundRect(width / 2 - w / 2, height / 2 - size * 0.7, w, size * 1.4, size * 0.25);
		ctx.fill();
		ctx.fillStyle = "#ffffff";
		ctx.fillText(text, width / 2, height / 2 + size * 0.04);
	},
};
