// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Annotation graphics for tutorials and reactions: arrows, hand-drawn circles,
 * boxes, underlines, marker highlights, ticks and crosses, speech bubbles,
 * numbered steps, and freehand drawings. Original drawings, all procedural.
 *
 * They "draw themselves in": with `drawIn` above zero the line grows over that
 * many seconds from the start of the clip (see GraphicDefinition.animated).
 */
import type { ParamDefinition, ParamValues } from "@/params";
import { GRAPHIC_TIME_PARAM, type GraphicDefinition } from "../types";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Point = { x: number; y: number };

const num = (params: ParamValues, key: string, fallback: number) => {
	const value = Number(params[key]);
	return Number.isFinite(value) ? value : fallback;
};
const str = (params: ParamValues, key: string, fallback: string) =>
	typeof params[key] === "string" ? (params[key] as string) : fallback;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 0..1: how much of the drawing is shown at this moment. */
export function drawProgress(params: ParamValues): number {
	const t = params[GRAPHIC_TIME_PARAM];
	const seconds = num(params, "drawIn", 0);
	if (typeof t !== "number" || seconds <= 0) return 1;
	return clamp01(t / seconds);
}

/** Smooth start and end, for line growth. */
const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
/** Overshoots a little, for pop-ins. */
const easeOutBack = (p: number) => {
	const c = 1.70158;
	return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
};

export function polylineLength(points: Point[]): number {
	let total = 0;
	for (let i = 1; i < points.length; i++) {
		total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
	}
	return total;
}

/** The first `fraction` of a polyline (by length). */
export function partialPolyline(points: Point[], fraction: number): Point[] {
	if (fraction >= 1 || points.length < 2) return points;
	if (fraction <= 0) return [];
	const target = polylineLength(points) * fraction;
	const out: Point[] = [points[0]];
	let walked = 0;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		const step = Math.hypot(b.x - a.x, b.y - a.y);
		if (walked + step >= target) {
			const k = step > 0 ? (target - walked) / step : 0;
			out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
			return out;
		}
		walked += step;
		out.push(b);
	}
	return out;
}

function strokePolyline(ctx: Ctx, points: Point[]) {
	if (points.length < 2) return;
	ctx.beginPath();
	ctx.moveTo(points[0].x, points[0].y);
	for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
	ctx.stroke();
}

function lineStyle(ctx: Ctx, color: string, width: number, glow = false) {
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = width;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.shadowColor = glow ? color : "transparent";
	ctx.shadowBlur = glow ? width * 1.6 : 0;
}

const COLOR = (key: string, label: string, value: string): ParamDefinition => ({
	key,
	label,
	type: "color",
	default: value,
});
const THICKNESS = (value: number): ParamDefinition => ({
	key: "thickness",
	label: "Thickness",
	type: "number",
	default: value,
	min: 2,
	max: 60,
	step: 1,
	shortLabel: "T",
});
const DRAW_IN = (value: number): ParamDefinition => ({
	key: "drawIn",
	label: "Draw-in time",
	type: "number",
	default: value,
	min: 0,
	max: 4,
	step: 0.1,
	shortLabel: "S",
});
const GLOW: ParamDefinition = { key: "glow", label: "Glow", type: "boolean", default: false };

/** Quadratic curve from a to b bending by `bend` (fraction of the box). */
function curvePoints(a: Point, b: Point, bend: number, size: number, count = 48): Point[] {
	const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const len = Math.hypot(dx, dy) || 1;
	const control = { x: mid.x + (dy / len) * bend * size, y: mid.y - (dx / len) * bend * size };
	const points: Point[] = [];
	for (let i = 0; i <= count; i++) {
		const t = i / count;
		const u = 1 - t;
		points.push({
			x: u * u * a.x + 2 * u * t * control.x + t * t * b.x,
			y: u * u * a.y + 2 * u * t * control.y + t * t * b.y,
		});
	}
	return points;
}

function arrowHead(ctx: Ctx, tip: Point, from: Point, size: number, style: string) {
	const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
	const spread = 0.5;
	const left = { x: tip.x - Math.cos(angle - spread) * size, y: tip.y - Math.sin(angle - spread) * size };
	const right = { x: tip.x - Math.cos(angle + spread) * size, y: tip.y - Math.sin(angle + spread) * size };
	ctx.beginPath();
	ctx.moveTo(left.x, left.y);
	ctx.lineTo(tip.x, tip.y);
	ctx.lineTo(right.x, right.y);
	if (style === "solid") {
		ctx.closePath();
		ctx.fill();
	}
	ctx.stroke();
}

/** Point a little back along the line from its end, for a steady head direction. */
function behind(points: Point[], fromEnd: boolean): Point {
	const n = points.length;
	const k = Math.min(n - 1, 4);
	return fromEnd ? points[n - 1 - k] : points[k];
}

export const arrowAnnotation: GraphicDefinition = {
	id: "arrow",
	name: "Arrow",
	keywords: ["arrow", "point", "pointer", "direction", "سهم"],
	animated: true,
	params: [
		COLOR("color", "Color", "#ff3b30"),
		THICKNESS(14),
		{ key: "bend", label: "Curve", type: "number", default: 25, min: -100, max: 100, step: 1, shortLabel: "C" },
		{
			key: "head",
			label: "Head",
			type: "select",
			default: "solid",
			options: [
				{ value: "solid", label: "Solid" },
				{ value: "open", label: "Open" },
			],
		},
		{ key: "double", label: "Both ends", type: "boolean", default: false },
		{ key: "dashed", label: "Dashed", type: "boolean", default: false },
		GLOW,
		DRAW_IN(0.6),
	],
	render({ ctx, params, width, height }) {
		const thickness = num(params, "thickness", 14);
		const headSize = thickness * 3 + 10;
		const pad = headSize * 0.7 + thickness;
		const a = { x: pad, y: height / 2 };
		const b = { x: width - pad, y: height / 2 };
		const points = curvePoints(a, b, num(params, "bend", 25) / 100 / 2.2, height);
		const shown = partialPolyline(points, easeInOut(drawProgress(params)));
		if (shown.length < 2) return;
		lineStyle(ctx, str(params, "color", "#ff3b30"), thickness, params.glow === true);
		if (params.dashed === true) ctx.setLineDash([thickness * 1.8, thickness * 1.6]);
		strokePolyline(ctx, shown);
		ctx.setLineDash([]);
		const head = str(params, "head", "solid");
		arrowHead(ctx, shown[shown.length - 1], behind(shown, true), headSize, head);
		if (params.double === true) arrowHead(ctx, shown[0], behind(shown, false), headSize, head);
	},
};

/** A slightly wobbly loop that overshoots where it started, like a pen circle. */
export function scribbleLoop(width: number, height: number, pad: number, roughness: number): Point[] {
	const cx = width / 2;
	const cy = height / 2;
	const rx = width / 2 - pad;
	const ry = height / 2 - pad;
	const turns = 1.12;
	const count = 120;
	const start = -2.3;
	const points: Point[] = [];
	for (let i = 0; i <= count; i++) {
		const t = i / count;
		const angle = start + t * turns * Math.PI * 2;
		const wobble =
			1 + roughness * (0.035 * Math.sin(angle * 3 + 0.7) + 0.02 * Math.sin(angle * 5 + 2.1)) - 0.06 * roughness * t;
		points.push({ x: cx + Math.cos(angle) * rx * wobble, y: cy + Math.sin(angle) * ry * wobble });
	}
	return points;
}

export const circleAnnotation: GraphicDefinition = {
	id: "pen-circle",
	name: "Pen circle",
	keywords: ["circle", "highlight", "mark", "pen", "ring", "دائرة"],
	animated: true,
	params: [
		COLOR("color", "Color", "#ff3b30"),
		THICKNESS(12),
		{ key: "roughness", label: "Roughness", type: "number", default: 50, min: 0, max: 100, step: 1, shortLabel: "R" },
		GLOW,
		DRAW_IN(0.7),
	],
	render({ ctx, params, width, height }) {
		const thickness = num(params, "thickness", 12);
		const points = scribbleLoop(width, height, thickness * 1.5 + 6, num(params, "roughness", 50) / 100);
		const shown = partialPolyline(points, easeInOut(drawProgress(params)));
		lineStyle(ctx, str(params, "color", "#ff3b30"), thickness, params.glow === true);
		strokePolyline(ctx, shown);
	},
};

export function roundedBoxPoints(width: number, height: number, pad: number, radius: number): Point[] {
	const r = Math.max(0, Math.min(radius, (width - 2 * pad) / 2, (height - 2 * pad) / 2));
	const left = pad;
	const top = pad;
	const right = width - pad;
	const bottom = height - pad;
	const points: Point[] = [];
	const arc = (cx: number, cy: number, from: number) => {
		for (let i = 0; i <= 8; i++) {
			const a = from + (i / 8) * (Math.PI / 2);
			points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
		}
	};
	points.push({ x: left + r, y: top });
	points.push({ x: right - r, y: top });
	arc(right - r, top + r, -Math.PI / 2);
	points.push({ x: right, y: bottom - r });
	arc(right - r, bottom - r, 0);
	points.push({ x: left + r, y: bottom });
	arc(left + r, bottom - r, Math.PI / 2);
	points.push({ x: left, y: top + r });
	arc(left + r, top + r, Math.PI);
	return points;
}

export const boxAnnotation: GraphicDefinition = {
	id: "pen-box",
	name: "Highlight box",
	keywords: ["box", "frame", "highlight", "rectangle", "focus", "مربع"],
	animated: true,
	params: [
		COLOR("color", "Color", "#ffd60a"),
		THICKNESS(10),
		{ key: "radius", label: "Corner radius", type: "number", default: 40, min: 0, max: 250, step: 1, shortLabel: "R" },
		{ key: "dashed", label: "Dashed", type: "boolean", default: false },
		GLOW,
		DRAW_IN(0.7),
	],
	render({ ctx, params, width, height }) {
		const thickness = num(params, "thickness", 10);
		const points = roundedBoxPoints(width, height, thickness / 2 + 4, num(params, "radius", 40));
		const shown = partialPolyline(points, easeInOut(drawProgress(params)));
		lineStyle(ctx, str(params, "color", "#ffd60a"), thickness, params.glow === true);
		if (params.dashed === true) ctx.setLineDash([thickness * 2, thickness * 1.5]);
		strokePolyline(ctx, shown);
		ctx.setLineDash([]);
	},
};

export const underlineAnnotation: GraphicDefinition = {
	id: "underline",
	name: "Underline",
	keywords: ["underline", "line", "wave", "squiggle", "خط"],
	animated: true,
	params: [
		COLOR("color", "Color", "#ff3b30"),
		THICKNESS(12),
		{
			key: "style",
			label: "Style",
			type: "select",
			default: "swoosh",
			options: [
				{ value: "straight", label: "Straight" },
				{ value: "swoosh", label: "Swoosh" },
				{ value: "wavy", label: "Wavy" },
				{ value: "double", label: "Double" },
			],
		},
		GLOW,
		DRAW_IN(0.5),
	],
	render({ ctx, params, width, height }) {
		const thickness = num(params, "thickness", 12);
		const style = str(params, "style", "swoosh");
		const pad = thickness + 6;
		const y = height / 2;
		const lines: Point[][] = [];
		if (style === "wavy") {
			const wave: Point[] = [];
			for (let i = 0; i <= 96; i++) {
				const x = pad + ((width - 2 * pad) * i) / 96;
				wave.push({ x, y: y + Math.sin((i / 96) * Math.PI * 8) * thickness * 1.3 });
			}
			lines.push(wave);
		} else if (style === "double") {
			lines.push(curvePoints({ x: pad, y: y - thickness * 1.3 }, { x: width - pad, y: y - thickness * 1.6 }, 0.01, height));
			lines.push(curvePoints({ x: pad + 20, y: y + thickness * 1.4 }, { x: width - pad - 10, y: y + thickness * 1.1 }, 0.01, height));
		} else {
			lines.push(curvePoints({ x: pad, y: y + 6 }, { x: width - pad, y: y - 6 }, style === "swoosh" ? 0.06 : 0, height));
		}
		const progress = easeInOut(drawProgress(params));
		lineStyle(ctx, str(params, "color", "#ff3b30"), thickness, params.glow === true);
		lines.forEach((line, i) => {
			const share = clamp01(progress * lines.length - i);
			strokePolyline(ctx, partialPolyline(line, share));
		});
	},
};

export const markerAnnotation: GraphicDefinition = {
	id: "marker",
	name: "Marker highlight",
	keywords: ["marker", "highlighter", "highlight", "text", "تظليل"],
	animated: true,
	params: [COLOR("color", "Color", "#ffe600"), { key: "opacity", label: "Opacity", type: "number", default: 45, min: 10, max: 100, step: 1, shortLabel: "O" }, DRAW_IN(0.5)],
	render({ ctx, params, width, height }) {
		const p = easeInOut(drawProgress(params));
		if (p <= 0) return;
		const band = height * 0.32;
		const top = height / 2 - band / 2;
		const left = 10;
		const right = left + (width - 20) * p;
		ctx.globalAlpha = num(params, "opacity", 45) / 100;
		ctx.fillStyle = str(params, "color", "#ffe600");
		// Slightly slanted, uneven edges, like a real marker stroke.
		ctx.beginPath();
		ctx.moveTo(left + 6, top + 4);
		ctx.lineTo(right, top);
		ctx.lineTo(right - 6, top + band - 2);
		ctx.lineTo(left, top + band + 3);
		ctx.closePath();
		ctx.fill();
		ctx.globalAlpha = 1;
	},
};

function tickOrCross(kind: "tick" | "cross"): GraphicDefinition {
	return {
		id: kind,
		name: kind === "tick" ? "Tick" : "Cross",
		keywords: kind === "tick" ? ["tick", "check", "correct", "yes", "صح"] : ["cross", "wrong", "no", "x", "خطأ"],
		animated: true,
		params: [COLOR("color", "Color", kind === "tick" ? "#34c759" : "#ff3b30"), THICKNESS(40), GLOW, DRAW_IN(0.45)],
		render({ ctx, params, width, height }) {
			const thickness = num(params, "thickness", 40);
			const pad = thickness + 8;
			const lines: Point[][] =
				kind === "tick"
					? [
							[
								{ x: pad, y: height * 0.55 },
								{ x: width * 0.4, y: height - pad * 1.4 },
								{ x: width - pad, y: pad * 1.3 },
							],
						]
					: [
							[
								{ x: pad, y: pad },
								{ x: width - pad, y: height - pad },
							],
							[
								{ x: width - pad, y: pad },
								{ x: pad, y: height - pad },
							],
						];
			const progress = easeInOut(drawProgress(params));
			lineStyle(ctx, str(params, "color", "#34c759"), thickness, params.glow === true);
			lines.forEach((line, i) => strokePolyline(ctx, partialPolyline(line, clamp01(progress * lines.length - i))));
		},
	};
}

export const tickAnnotation = tickOrCross("tick");
export const crossAnnotation = tickOrCross("cross");

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const FONT_STACK = '"Segoe UI", Tahoma, "Noto Sans Arabic", system-ui, sans-serif';

/** Word-wraps `text` to fit `maxWidth` at the current font. */
export function wrapText(measure: (s: string) => number, text: string, maxWidth: number): string[] {
	const lines: string[] = [];
	for (const paragraph of text.split("\n")) {
		let line = "";
		for (const word of paragraph.split(/\s+/).filter(Boolean)) {
			const next = line ? `${line} ${word}` : word;
			if (line && measure(next) > maxWidth) {
				lines.push(line);
				line = word;
			} else {
				line = next;
			}
		}
		lines.push(line);
	}
	return lines;
}

/** Text centred in a box, shrunk until it fits. */
function fitText(
	ctx: Ctx,
	text: string,
	box: { x: number; y: number; w: number; h: number },
	color: string,
	weight = 700,
	maxSize = 72,
) {
	if (!text.trim()) return;
	const rtl = ARABIC.test(text);
	let size = Math.min(box.h, maxSize);
	let lines: string[] = [text];
	for (; size > 10; size *= 0.9) {
		ctx.font = `${weight} ${Math.round(size)}px ${FONT_STACK}`;
		lines = wrapText((s) => ctx.measureText(s).width, text, box.w);
		const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
		if (lines.length * size * 1.2 <= box.h && widest <= box.w) break;
	}
	ctx.fillStyle = color;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.shadowBlur = 0;
	ctx.shadowColor = "transparent";
	if ("direction" in ctx) (ctx as { direction: string }).direction = rtl ? "rtl" : "ltr";
	const lineHeight = size * 1.2;
	const top = box.y + box.h / 2 - ((lines.length - 1) * lineHeight) / 2;
	lines.forEach((line, i) => ctx.fillText(line, box.x + box.w / 2, top + i * lineHeight));
}

/** Pop-in scale and fade around the centre. */
function popIn(ctx: Ctx, params: ParamValues, width: number, height: number): boolean {
	const p = drawProgress(params);
	if (p <= 0) return false;
	if (p < 1) {
		const s = Math.max(0.01, easeOutBack(p));
		ctx.translate(width / 2, height / 2);
		ctx.scale(s, s);
		ctx.translate(-width / 2, -height / 2);
		ctx.globalAlpha = clamp01(p * 2.5);
	}
	return true;
}

export const bubbleAnnotation: GraphicDefinition = {
	id: "speech-bubble",
	name: "Speech bubble",
	keywords: ["bubble", "speech", "callout", "talk", "comment", "say", "فقاعة"],
	animated: true,
	params: [
		{ key: "text", label: "Text", type: "text", default: "Look here!" },
		COLOR("fill", "Fill color", "#ffffff"),
		COLOR("textColor", "Text color", "#111111"),
		{
			key: "tail",
			label: "Tail",
			type: "select",
			default: "bottom-left",
			options: [
				{ value: "bottom-left", label: "Bottom left" },
				{ value: "bottom-right", label: "Bottom right" },
				{ value: "left", label: "Left" },
				{ value: "right", label: "Right" },
				{ value: "none", label: "None" },
			],
		},
		{
			key: "shape",
			label: "Shape",
			type: "select",
			default: "round",
			options: [
				{ value: "round", label: "Rounded" },
				{ value: "oval", label: "Oval" },
				{ value: "shout", label: "Shout" },
			],
		},
		COLOR("stroke", "Color", "#111111"),
		{ key: "strokeWidth", label: "Width", type: "number", default: 6, min: 0, max: 30, step: 1, shortLabel: "W", group: "stroke" },
		DRAW_IN(0.35),
	],
	render({ ctx, params, width, height }) {
		if (!popIn(ctx, params, width, height)) return;
		const strokeWidth = num(params, "strokeWidth", 6);
		const tail = str(params, "tail", "bottom-left");
		const shape = str(params, "shape", "round");
		const m = strokeWidth + 6;
		const tailRoom = tail === "none" ? 0 : 70;
		const body = {
			x: m + (tail === "left" ? tailRoom : 0),
			y: tail.startsWith("bottom") ? m + 20 : m + height * 0.14,
			w: width - 2 * m - (tail === "left" || tail === "right" ? tailRoom : 0),
			h: tail.startsWith("bottom") ? height - 2 * m - tailRoom - 20 : height * 0.72 - 2 * m,
		};
		const path = new Path2D();
		let tailPath: Path2D | null = null;
		if (shape === "shout") {
			const cx = body.x + body.w / 2;
			const cy = body.y + body.h / 2;
			const spikes = 14;
			for (let i = 0; i <= spikes * 2; i++) {
				const a = (i / (spikes * 2)) * Math.PI * 2;
				const r = i % 2 === 0 ? 1 : 0.8;
				const x = cx + Math.cos(a) * (body.w / 2) * r;
				const y = cy + Math.sin(a) * (body.h / 2) * r;
				if (i === 0) path.moveTo(x, y);
				else path.lineTo(x, y);
			}
			path.closePath();
		} else if (shape === "oval") {
			path.ellipse(body.x + body.w / 2, body.y + body.h / 2, body.w / 2, body.h / 2, 0, 0, Math.PI * 2);
		} else {
			path.roundRect(body.x, body.y, body.w, body.h, Math.min(60, body.h / 3));
		}
		if (tail !== "none") {
			const t = new Path2D();
			const bottom = body.y + body.h;
			const midY = body.y + body.h / 2;
			if (tail === "bottom-left") {
				t.moveTo(body.x + body.w * 0.2, bottom - 30);
				t.lineTo(body.x + body.w * 0.1, bottom + tailRoom);
				t.lineTo(body.x + body.w * 0.38, bottom - 30);
			} else if (tail === "bottom-right") {
				t.moveTo(body.x + body.w * 0.8, bottom - 30);
				t.lineTo(body.x + body.w * 0.9, bottom + tailRoom);
				t.lineTo(body.x + body.w * 0.62, bottom - 30);
			} else if (tail === "left") {
				t.moveTo(body.x + 30, midY - 28);
				t.lineTo(body.x - tailRoom, midY + 30);
				t.lineTo(body.x + 30, midY + 22);
			} else {
				t.moveTo(body.x + body.w - 30, midY - 28);
				t.lineTo(body.x + body.w + tailRoom, midY + 30);
				t.lineTo(body.x + body.w - 30, midY + 22);
			}
			t.closePath();
			tailPath = t;
		}
		ctx.fillStyle = str(params, "fill", "#ffffff");
		if (strokeWidth > 0) {
			// Outline first at double width; the fills then cover its inner half,
			// so body and tail read as one shape.
			ctx.strokeStyle = str(params, "stroke", "#111111");
			ctx.lineWidth = strokeWidth * 2;
			ctx.lineJoin = "round";
			ctx.stroke(path);
			if (tailPath) ctx.stroke(tailPath);
		}
		ctx.fill(path);
		if (tailPath) ctx.fill(tailPath);
		const inset = shape === "round" ? 0.1 : 0.2;
		fitText(
			ctx,
			str(params, "text", ""),
			{ x: body.x + body.w * inset, y: body.y + body.h * inset, w: body.w * (1 - 2 * inset), h: body.h * (1 - 2 * inset) },
			str(params, "textColor", "#111111"),
		);
	},
};

export const stepAnnotation: GraphicDefinition = {
	id: "step-number",
	name: "Step number",
	keywords: ["number", "step", "badge", "count", "rank", "رقم"],
	animated: true,
	params: [
		{ key: "text", label: "Text", type: "text", default: "1" },
		COLOR("fill", "Fill color", "#2563eb"),
		COLOR("textColor", "Text color", "#ffffff"),
		COLOR("stroke", "Color", "#ffffff"),
		{ key: "strokeWidth", label: "Width", type: "number", default: 14, min: 0, max: 40, step: 1, shortLabel: "W", group: "stroke" },
		DRAW_IN(0.3),
	],
	render({ ctx, params, width, height }) {
		if (!popIn(ctx, params, width, height)) return;
		const strokeWidth = num(params, "strokeWidth", 14);
		const r = Math.min(width, height) / 2 - strokeWidth - 4;
		ctx.beginPath();
		ctx.arc(width / 2, height / 2, r, 0, Math.PI * 2);
		ctx.fillStyle = str(params, "fill", "#2563eb");
		ctx.shadowColor = "rgba(0,0,0,0.35)";
		ctx.shadowBlur = 18;
		ctx.fill();
		ctx.shadowBlur = 0;
		if (strokeWidth > 0) {
			ctx.lineWidth = strokeWidth;
			ctx.strokeStyle = str(params, "stroke", "#ffffff");
			ctx.stroke();
		}
		const side = r * 1.25;
		fitText(ctx, str(params, "text", "1"), { x: width / 2 - side / 2, y: height / 2 - side / 2, w: side, h: side }, str(params, "textColor", "#ffffff"), 800, 220);
	},
};

/**
 * Freehand path data: strokes separated by ";", points "x,y" in 0..1000 of the
 * graphic's square.
 */
export function encodeStrokes(strokes: Point[][]): string {
	return strokes
		.filter((stroke) => stroke.length > 0)
		.map((stroke) => stroke.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(" "))
		.join(";");
}

export function decodeStrokes(data: string): Point[][] {
	if (!data) return [];
	return data.split(";").map((stroke) =>
		stroke
			.trim()
			.split(/\s+/)
			.map((pair) => {
				const [x, y] = pair.split(",").map(Number);
				return { x, y };
			})
			.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
	);
}

export const drawingAnnotation: GraphicDefinition = {
	id: "drawing",
	name: "Drawing",
	keywords: ["drawing", "pen", "freehand", "sketch", "رسم"],
	animated: true,
	hidden: true,
	params: [
		{ key: "path", label: "Path", type: "text", default: "", hidden: true },
		COLOR("color", "Color", "#ff3b30"),
		THICKNESS(10),
		{
			key: "pen",
			label: "Pen",
			type: "select",
			default: "pen",
			options: [
				{ value: "pen", label: "Pen" },
				{ value: "marker", label: "Marker" },
				{ value: "neon", label: "Neon" },
			],
		},
		DRAW_IN(0),
	],
	render({ ctx, params, width, height }) {
		const strokes = decodeStrokes(str(params, "path", "")).map((stroke) =>
			stroke.map((p) => ({ x: (p.x / 1000) * width, y: (p.y / 1000) * height })),
		);
		const pen = str(params, "pen", "pen");
		const thickness = num(params, "thickness", 10);
		lineStyle(ctx, str(params, "color", "#ff3b30"), thickness, pen === "neon");
		if (pen === "marker") {
			ctx.globalAlpha = 0.45;
			ctx.lineCap = "square";
		}
		const lengths = strokes.map((s) => Math.max(polylineLength(s), 1));
		const total = lengths.reduce((a, b) => a + b, 0);
		let budget = drawProgress(params) * total;
		strokes.forEach((stroke, i) => {
			if (budget <= 0) return;
			const share = Math.min(1, budget / lengths[i]);
			budget -= lengths[i];
			const shown = partialPolyline(stroke, share);
			if (shown.length === 1) {
				ctx.beginPath();
				ctx.arc(shown[0].x, shown[0].y, thickness / 2, 0, Math.PI * 2);
				ctx.fill();
			} else {
				strokePolyline(ctx, shown);
			}
		});
		if (pen === "neon") {
			// A white core over the coloured glow.
			ctx.shadowBlur = 0;
			ctx.strokeStyle = "rgba(255,255,255,0.85)";
			ctx.lineWidth = Math.max(1, thickness * 0.35);
			budget = drawProgress(params) * total;
			strokes.forEach((stroke, i) => {
				if (budget <= 0) return;
				const share = Math.min(1, budget / lengths[i]);
				budget -= lengths[i];
				strokePolyline(ctx, partialPolyline(stroke, share));
			});
		}
		ctx.globalAlpha = 1;
	},
};

const LOGICAL = 512;

const LIBRARY_SCALE: Record<string, number> = {
	arrow: 0.45,
	"pen-circle": 0.45,
	"pen-box": 0.45,
	underline: 0.5,
	marker: 0.5,
	tick: 0.3,
	cross: 0.3,
	"speech-bubble": 0.45,
	"step-number": 0.18,
};

export const ANNOTATION_GRAPHICS: GraphicDefinition[] = [
	arrowAnnotation,
	circleAnnotation,
	boxAnnotation,
	underlineAnnotation,
	markerAnnotation,
	tickAnnotation,
	crossAnnotation,
	bubbleAnnotation,
	stepAnnotation,
	drawingAnnotation,
].map((definition) => ({
	...definition,
	section: "annotations",
	defaultScale: LIBRARY_SCALE[definition.id],
	// Drawn in a 512-unit square whatever the target size (thumbnails are tiny).
	render: ({ ctx, params, width, height }) => {
		ctx.save();
		ctx.scale(width / LOGICAL, height / LOGICAL);
		try {
			definition.render({ ctx, params, width: LOGICAL, height: LOGICAL });
		} finally {
			ctx.restore();
		}
	},
}));
