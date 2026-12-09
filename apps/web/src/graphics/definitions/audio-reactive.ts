// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Graphics that move with the project's sound (bars, wave, circle) and ones
 * that show time passing (progress bar, progress ring, timer). Original.
 */
import { spectrumAt } from "@/audio-visual/spectrum-store";
import type { ParamDefinition, ParamValues } from "@/params";
import {
	GRAPHIC_DURATION_PARAM,
	GRAPHIC_TIME_PARAM,
	GRAPHIC_TIMELINE_TIME_PARAM,
	type GraphicDefinition,
} from "../types";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const num = (params: ParamValues, key: string, fallback: number) => {
	const value = Number(params[key]);
	return Number.isFinite(value) ? value : fallback;
};
const str = (params: ParamValues, key: string, fallback: string) =>
	typeof params[key] === "string" ? (params[key] as string) : fallback;

/** Band levels now, or a still sample shape for thumbnails. */
export function levels(params: ParamValues, count: number): Float32Array {
	const t = params[GRAPHIC_TIMELINE_TIME_PARAM];
	const gain = num(params, "sensitivity", 100) / 100;
	if (typeof t !== "number") {
		const sample = new Float32Array(count);
		for (let i = 0; i < count; i++) {
			const x = i / Math.max(1, count - 1);
			sample[i] = 0.25 + 0.55 * Math.abs(Math.sin(x * 7.3 + 0.6)) * (1 - x * 0.45);
		}
		return sample;
	}
	const values = spectrumAt(t, count);
	for (let i = 0; i < values.length; i++) values[i] = Math.min(1, values[i] * gain);
	return values;
}

/** 0..1 of the clip played; a sample value for thumbnails. */
export function progress(params: ParamValues): number {
	const t = params[GRAPHIC_TIME_PARAM];
	const d = params[GRAPHIC_DURATION_PARAM];
	if (typeof t !== "number" || typeof d !== "number" || d <= 0) return 0.62;
	return Math.max(0, Math.min(1, t / d));
}

function gradient(ctx: Ctx, params: ParamValues, x0: number, y0: number, x1: number, y1: number) {
	const g = ctx.createLinearGradient(x0, y0, x1, y1);
	g.addColorStop(0, str(params, "color", "#38bdf8"));
	g.addColorStop(1, str(params, "color2", "#a855f7"));
	return g;
}

const COLORS: ParamDefinition[] = [
	{ key: "color", label: "Color", type: "color", default: "#38bdf8" },
	{ key: "color2", label: "Second color", type: "color", default: "#a855f7" },
];
const SENSITIVITY: ParamDefinition = {
	key: "sensitivity",
	label: "Sensitivity",
	type: "number",
	default: 110,
	min: 30,
	max: 250,
	step: 5,
	shortLabel: "S",
};

export const audioBars: GraphicDefinition = {
	id: "audio-bars",
	name: "Audio bars",
	keywords: ["audio", "music", "visualizer", "equalizer", "spectrum", "bars", "موجات"],
	animated: true,
	audioReactive: true,
	params: [
		...COLORS,
		{ key: "count", label: "Bars", type: "number", default: 28, min: 6, max: 72, step: 1, shortLabel: "N" },
		{
			key: "style",
			label: "Style",
			type: "select",
			default: "bars",
			options: [
				{ value: "bars", label: "Bars" },
				{ value: "mirror", label: "Mirrored" },
				{ value: "dots", label: "Dots" },
			],
		},
		{ key: "gap", label: "Gap", type: "number", default: 35, min: 0, max: 80, step: 1, shortLabel: "G" },
		SENSITIVITY,
	],
	render({ ctx, params, width, height }) {
		const count = Math.round(num(params, "count", 28));
		const style = str(params, "style", "bars");
		const values = levels(params, count);
		const slot = width / count;
		const barW = Math.max(1, slot * (1 - num(params, "gap", 35) / 100));
		const fill = gradient(ctx, params, 0, height, width, 0);
		ctx.fillStyle = fill;
		const radius = Math.min(barW / 2, 12);
		for (let i = 0; i < count; i++) {
			const level = Math.max(0.03, values[i]);
			const x = i * slot + (slot - barW) / 2;
			if (style === "dots") {
				const dots = Math.max(1, Math.round(level * 12));
				const step = height / 13;
				for (let d = 0; d < dots; d++) {
					ctx.beginPath();
					ctx.arc(x + barW / 2, height - step * (d + 0.7), Math.min(barW, step) * 0.4, 0, Math.PI * 2);
					ctx.fill();
				}
				continue;
			}
			const h = level * height * (style === "mirror" ? 1 : 0.96);
			const y = style === "mirror" ? (height - h) / 2 : height - h;
			ctx.beginPath();
			ctx.roundRect(x, y, barW, h, radius);
			ctx.fill();
		}
	},
};

export const audioWave: GraphicDefinition = {
	id: "audio-wave",
	name: "Audio wave",
	keywords: ["audio", "wave", "music", "visualizer", "line", "voice", "موجة"],
	animated: true,
	audioReactive: true,
	params: [
		...COLORS,
		{ key: "thickness", label: "Thickness", type: "number", default: 8, min: 1, max: 40, step: 1, shortLabel: "T" },
		{ key: "filled", label: "Filled", type: "boolean", default: true },
		SENSITIVITY,
	],
	render({ ctx, params, width, height }) {
		const count = 32;
		const values = levels(params, count);
		const mid = height / 2;
		const points: Array<{ x: number; y: number }> = [];
		// Mirror the spectrum so the wave is symmetric, low notes in the middle.
		for (let i = 0; i <= count * 2; i++) {
			const band = Math.abs(count - i);
			const v = values[Math.min(count - 1, band)];
			points.push({ x: (i / (count * 2)) * width, y: v * (height * 0.45) * Math.sin((i / (count * 2)) * Math.PI) });
		}
		const path = (sign: 1 | -1) => {
			ctx.moveTo(points[0].x, mid);
			for (let i = 1; i < points.length; i++) {
				const p = points[i - 1];
				const q = points[i];
				const cx = (p.x + q.x) / 2;
				ctx.quadraticCurveTo(p.x, mid - sign * p.y, cx, mid - sign * (p.y + q.y) / 2);
			}
			ctx.lineTo(width, mid);
		};
		const fill = gradient(ctx, params, 0, 0, width, 0);
		ctx.lineJoin = "round";
		ctx.lineCap = "round";
		if (params.filled !== false) {
			ctx.beginPath();
			path(1);
			path(-1);
			ctx.globalAlpha = 0.35;
			ctx.fillStyle = fill;
			ctx.fill();
			ctx.globalAlpha = 1;
		}
		ctx.strokeStyle = fill;
		ctx.lineWidth = num(params, "thickness", 8);
		ctx.beginPath();
		path(1);
		ctx.stroke();
		ctx.beginPath();
		path(-1);
		ctx.stroke();
	},
};

export const audioCircle: GraphicDefinition = {
	id: "audio-circle",
	name: "Audio circle",
	keywords: ["audio", "circle", "radial", "music", "visualizer", "podcast", "دائرة"],
	animated: true,
	audioReactive: true,
	params: [
		...COLORS,
		{ key: "count", label: "Bars", type: "number", default: 64, min: 16, max: 128, step: 1, shortLabel: "N" },
		{ key: "ring", label: "Ring", type: "number", default: 52, min: 20, max: 80, step: 1, shortLabel: "R" },
		SENSITIVITY,
	],
	render({ ctx, params, width, height }) {
		const count = Math.round(num(params, "count", 64));
		const half = Math.ceil(count / 2);
		const values = levels(params, half);
		const cx = width / 2;
		const cy = height / 2;
		const outer = Math.min(width, height) / 2;
		const inner = outer * (num(params, "ring", 52) / 100);
		const room = outer - inner - 4;
		const barW = Math.max(2, ((2 * Math.PI * inner) / count) * 0.6);
		ctx.lineCap = "round";
		ctx.lineWidth = barW;
		ctx.strokeStyle = gradient(ctx, params, 0, 0, width, height);
		for (let i = 0; i < count; i++) {
			// Mirrored left/right so the shape stays balanced.
			const v = values[i < half ? i : count - 1 - i] ?? 0;
			const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
			const length = Math.max(barW, v * room);
			ctx.beginPath();
			ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
			ctx.lineTo(cx + Math.cos(angle) * (inner + length), cy + Math.sin(angle) * (inner + length));
			ctx.stroke();
		}
		ctx.beginPath();
		ctx.arc(cx, cy, inner - barW, 0, Math.PI * 2);
		ctx.lineWidth = Math.max(2, barW * 0.6);
		ctx.stroke();
	},
};

export const progressBar: GraphicDefinition = {
	id: "progress-bar",
	name: "Progress bar",
	keywords: ["progress", "bar", "timeline", "loading", "reels", "شريط"],
	animated: true,
	params: [
		{ key: "color", label: "Color", type: "color", default: "#ff2d55" },
		{ key: "track", label: "Track color", type: "color", default: "#ffffff" },
		{ key: "trackOpacity", label: "Track opacity", type: "number", default: 30, min: 0, max: 100, step: 1, shortLabel: "O" },
		{ key: "thickness", label: "Thickness", type: "number", default: 14, min: 2, max: 120, step: 1, shortLabel: "T" },
		{ key: "rounded", label: "Rounded", type: "boolean", default: true },
		{ key: "reverse", label: "Right to left", type: "boolean", default: false },
	],
	render({ ctx, params, width, height }) {
		const thickness = num(params, "thickness", 14);
		const y = height / 2 - thickness / 2;
		const radius = params.rounded === false ? 0 : thickness / 2;
		ctx.globalAlpha = num(params, "trackOpacity", 30) / 100;
		ctx.fillStyle = str(params, "track", "#ffffff");
		ctx.beginPath();
		ctx.roundRect(0, y, width, thickness, radius);
		ctx.fill();
		ctx.globalAlpha = 1;
		const w = width * progress(params);
		if (w <= 0) return;
		ctx.fillStyle = str(params, "color", "#ff2d55");
		ctx.beginPath();
		ctx.roundRect(params.reverse === true ? width - w : 0, y, w, thickness, Math.min(radius, w / 2));
		ctx.fill();
	},
	placeOnCanvas: (canvas) => {
		// Across the full width, along the bottom edge.
		const scale = canvas.width / Math.min(canvas.width, canvas.height);
		const shown = Math.min(canvas.width, canvas.height) * scale; // the square's side on screen
		const thickness = (14 / 512) * shown;
		return {
			"transform.scaleX": scale,
			"transform.scaleY": scale,
			"transform.positionX": 0,
			"transform.positionY": Math.round(canvas.height / 2 - thickness / 2),
		};
	},
	spanProject: true,
};

export const progressRing: GraphicDefinition = {
	id: "progress-ring",
	name: "Progress ring",
	keywords: ["progress", "ring", "circle", "timer", "loading", "حلقة"],
	animated: true,
	params: [
		{ key: "color", label: "Color", type: "color", default: "#22c55e" },
		{ key: "track", label: "Track color", type: "color", default: "#ffffff" },
		{ key: "thickness", label: "Thickness", type: "number", default: 36, min: 4, max: 120, step: 1, shortLabel: "T" },
		{ key: "percent", label: "Show percent", type: "boolean", default: true },
	],
	render({ ctx, params, width, height }) {
		const thickness = num(params, "thickness", 36);
		const r = Math.min(width, height) / 2 - thickness / 2 - 4;
		const p = progress(params);
		ctx.lineWidth = thickness;
		ctx.lineCap = "round";
		ctx.globalAlpha = 0.25;
		ctx.strokeStyle = str(params, "track", "#ffffff");
		ctx.beginPath();
		ctx.arc(width / 2, height / 2, r, 0, Math.PI * 2);
		ctx.stroke();
		ctx.globalAlpha = 1;
		ctx.strokeStyle = str(params, "color", "#22c55e");
		if (p > 0) {
			ctx.beginPath();
			ctx.arc(width / 2, height / 2, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
			ctx.stroke();
		}
		if (params.percent !== false) {
			ctx.fillStyle = str(params, "track", "#ffffff");
			ctx.font = `700 ${Math.round(r * 0.6)}px "Segoe UI", system-ui, sans-serif`;
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			ctx.fillText(`${Math.round(p * 100)}%`, width / 2, height / 2);
		}
	},
};

/** "1:05" or "65" for a number of seconds. */
export function formatTimer(seconds: number, format: string): string {
	const s = Math.max(0, Math.ceil(seconds - 1e-6));
	if (format === "seconds") return String(s);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const timerGraphic: GraphicDefinition = {
	id: "timer",
	name: "Timer",
	keywords: ["timer", "countdown", "clock", "count", "stopwatch", "عداد", "مؤقت"],
	animated: true,
	params: [
		{
			key: "mode",
			label: "Counts",
			type: "select",
			default: "down",
			options: [
				{ value: "down", label: "Down" },
				{ value: "up", label: "Up" },
			],
		},
		{
			key: "format",
			label: "Format",
			type: "select",
			default: "clock",
			options: [
				{ value: "clock", label: "0:00" },
				{ value: "seconds", label: "Seconds" },
			],
		},
		{ key: "color", label: "Color", type: "color", default: "#ffffff" },
		{ key: "background", label: "Background", type: "boolean", default: true },
		{ key: "backgroundColor", label: "Background color", type: "color", default: "#111111" },
	],
	render({ ctx, params, width, height }) {
		const t = params[GRAPHIC_TIME_PARAM];
		const d = params[GRAPHIC_DURATION_PARAM];
		const elapsed = typeof t === "number" ? t : 0;
		const total = typeof d === "number" ? d : 60;
		const seconds = str(params, "mode", "down") === "up" ? Math.floor(elapsed) : total - elapsed;
		const text = formatTimer(seconds, str(params, "format", "clock"));
		const size = height * 0.32;
		ctx.font = `800 ${Math.round(size)}px "Segoe UI", system-ui, sans-serif`;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		if ("direction" in ctx) (ctx as { direction: string }).direction = "ltr";
		const w = Math.min(width - 8, ctx.measureText(text).width + size * 0.9);
		if (params.background !== false) {
			ctx.fillStyle = str(params, "backgroundColor", "#111111");
			ctx.globalAlpha = 0.8;
			ctx.beginPath();
			ctx.roundRect(width / 2 - w / 2, height / 2 - size * 0.75, w, size * 1.5, size * 0.4);
			ctx.fill();
			ctx.globalAlpha = 1;
		}
		ctx.fillStyle = str(params, "color", "#ffffff");
		ctx.fillText(text, width / 2, height / 2 + size * 0.04);
	},
	spanProject: true,
};

const LOGICAL = 512;
const LIBRARY_SCALE: Record<string, number> = {
	"audio-bars": 0.45,
	"audio-wave": 0.6,
	"audio-circle": 0.5,
	"progress-ring": 0.2,
	timer: 0.3,
};

export const AUDIO_GRAPHICS: GraphicDefinition[] = [audioBars, audioWave, audioCircle, progressBar, progressRing, timerGraphic].map(
	(definition) => ({
		...definition,
		section: "audio" as const,
		defaultScale: LIBRARY_SCALE[definition.id],
		render: ({ ctx, params, width, height }) => {
			ctx.save();
			ctx.scale(width / LOGICAL, height / LOGICAL);
			try {
				definition.render({ ctx, params, width: LOGICAL, height: LOGICAL });
			} finally {
				ctx.restore();
			}
		},
	}),
);

export const AUDIO_REACTIVE_IDS = new Set(AUDIO_GRAPHICS.filter((d) => d.audioReactive).map((d) => d.id));
