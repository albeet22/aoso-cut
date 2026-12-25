// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

/**
 * Plays a template's plan on a small canvas, with the same transitions,
 * animations, effects and text styles the finished video will have.
 */
import { loadFullFont } from "@/fonts/google-fonts";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import { applyClipFx } from "@/fx/engine";
import { type ClipMotion, DEFAULT_LOOP_SPEED, getMotionPreset } from "@/motion/definitions";
import { clampMotionSeconds } from "@/motion/runtime";
import { steadyScale } from "@/motion/steady";
import { drawLayer, drawTurned } from "@/preview-art/layer";
import { isTurned } from "@/transitions/apply";
import { drawText } from "@/preview-art/text";
import type { TextElement } from "@/timeline";
import { getTransitionDefinition, type TransitionFrame } from "@/transitions/definitions";
import { behindAt, drawBehind } from "@/transitions/gaps";
import { mergeFrames } from "@/transitions/runtime";
import { planDuration, type TemplateGlass, type TemplatePlan, type TemplateText } from "./definitions";
import { maskFontSize, templateTextParams } from "./text";

interface ReadyText {
	text: TemplateText;
	params: TextElement["params"];
}

/** A plan with its fonts loaded and its texts sized. */
export interface ReadyPlan {
	plan: TemplatePlan;
	texts: ReadyText[];
	/** Start of each clip, in seconds. */
	starts: number[];
	seconds: number;
	/** The moment that shows it best: its title, on screen. */
	poster: number;
	/** Remembers the effects' canvases between frames. */
	owner: object;
}

function fontsOf(plan: TemplatePlan): string[] {
	const texts = plan.texts.map((text) => String(templateTextParams(text, plan.canvas, false).fontFamily ?? ""));
	const masks = plan.clips.map((clip) => clip.textMask?.fontFamily ?? "");
	return [...new Set([...texts, ...masks])].filter((family) => family && !SYSTEM_FONTS.has(family));
}

export async function readyPlan(plan: TemplatePlan): Promise<ReadyPlan> {
	await Promise.all(fontsOf(plan).map((family) => loadFullFont({ family }).catch(() => undefined)));
	const starts: number[] = [];
	let at = 0;
	for (const clip of plan.clips) {
		starts.push(at);
		at += clip.seconds;
	}
	const [title] = plan.texts;
	return {
		plan,
		texts: plan.texts.map((text) => ({ text, params: templateTextParams(text, plan.canvas) })),
		starts,
		seconds: planDuration(plan),
		poster: title ? title.start + Math.min(title.seconds * 0.55, 1) : 1.2,
		owner: {},
	};
}

/** Where an animated clip or text is at `time` seconds into its own life. */
function motionAt(motion: ClipMotion | undefined, time: number, seconds: number): TransitionFrame {
	let frame: TransitionFrame = {};
	const add = (more: TransitionFrame | undefined) => {
		if (more) frame = mergeFrames(frame, more);
	};
	if (motion?.loop) add(getMotionPreset(motion.loop.type)?.frame(0, time, motion.loop.speed ?? DEFAULT_LOOP_SPEED));
	if (motion?.in) {
		const p = time / clampMotionSeconds(motion.in.duration);
		if (p < 1) add(getMotionPreset(motion.in.type)?.frame(Math.max(0, p), time, 1));
	}
	if (motion?.out) {
		const p = 1 - (seconds - time) / clampMotionSeconds(motion.out.duration);
		if (p > 0) add(getMotionPreset(motion.out.type)?.frame(Math.min(1, p), time, 1));
	}
	return frame;
}

/** The picture cropped to the frame, kept until another one takes its place. */
function covered(picture: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
	const key = `${width}x${height}`;
	let sizes = crops.get(picture);
	if (!sizes) crops.set(picture, (sizes = new Map()));
	const known = sizes.get(key);
	if (known) return known;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const scale = Math.max(width / picture.width, height / picture.height);
	const w = picture.width * scale;
	const h = picture.height * scale;
	canvas.getContext("2d")?.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h);
	if (sizes.size > 4) sizes.clear();
	sizes.set(key, canvas);
	return canvas;
}
const crops = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();

function drawGlass(ctx: CanvasRenderingContext2D, glass: TemplateGlass, width: number, height: number): void {
	const w = glass.width * width;
	const h = glass.height * height;
	const x = glass.x * width - w / 2;
	const y = glass.y * height - h / 2;
	const behind = document.createElement("canvas");
	behind.width = width;
	behind.height = height;
	behind.getContext("2d")?.drawImage(ctx.canvas, 0, 0);
	ctx.save();
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, (Math.min(w, h) / 2) * (glass.radius / 50));
	ctx.clip();
	ctx.filter = `blur(${((glass.blur / 100) * Math.min(width, height)) / 14}px)`;
	ctx.drawImage(behind, 0, 0);
	ctx.filter = "none";
	ctx.fillStyle = glass.tint;
	ctx.fill();
	if (glass.border) {
		ctx.strokeStyle = glass.border;
		ctx.lineWidth = 2;
		ctx.stroke();
	}
	ctx.restore();
}

export function drawPlan({
	ctx,
	ready,
	pictures,
	time,
}: {
	ctx: CanvasRenderingContext2D;
	ready: ReadyPlan;
	pictures: HTMLCanvasElement[];
	time: number;
}): void {
	const { plan, starts, texts } = ready;
	const { width, height } = ctx.canvas;
	const scale = width / plan.canvas.width;
	ctx.fillStyle = plan.background ?? "#000000";
	ctx.fillRect(0, 0, width, height);

	plan.clips.forEach((clip, i) => {
		const start = starts[i];
		const end = start + clip.seconds;
		const half = (clip.transition?.duration ?? 0) / 2;
		const next = plan.clips[i + 1]?.transition;
		const nextHalf = (next?.duration ?? 0) / 2;
		if (time < start - half || time >= end + nextHalf) return;

		// The clip under a transition holds its first or last frame.
		const local = Math.min(clip.seconds, Math.max(0, time - start));
		const loop = clip.motion?.loop;
		const steady = steadyScale({ type: loop?.type, speed: loop?.speed, ...plan.canvas });
		let frame = mergeFrames({ scale: steady }, motionAt(clip.motion, local, clip.seconds));
		let behind = 0;
		if (clip.transition && time < start + half) {
			const into = getTransitionDefinition(clip.transition.type)?.incoming((time - start + half) / (half * 2));
			if (into) frame = mergeFrames(frame, into);
		}
		if (next && time >= end - nextHalf) {
			const leaving = getTransitionDefinition(next.type);
			const p = (time - end + nextHalf) / (nextHalf * 2);
			if (leaving) {
				frame = mergeFrames(frame, leaving.outgoing(p));
				if (!clip.textMask) behind = behindAt(leaving, p);
			}
		}

		const picture = pictures[clip.media % pictures.length];
		const plain = covered(picture, width, height);
		const source = clip.fx?.length
			? applyClipFx({
					owner: ready.owner,
					source: plain,
					width,
					height,
					fx: clip.fx.map((fx, n) => ({ ...fx, id: `${i}-${n}` })),
					time: local,
					frameKey: `${i}:${pictures.indexOf(picture)}:${width}`,
				})
			: plain;
		if (behind > 0) {
			ctx.globalAlpha = behind;
			drawBehind(ctx, { source, width, height }, width, height);
			ctx.globalAlpha = 1;
		}
		const letters = clip.textMask;
		drawLayer({
			ctx,
			picture: source,
			frame,
			width,
			height,
			cut:
				letters &&
				((layer) => {
					layer.globalCompositeOperation = "destination-in";
					layer.font = `${letters.fontWeight ?? "bold"} ${maskFontSize(letters, plan.canvas) * plan.canvas.height * scale}px "${letters.fontFamily}", sans-serif`;
					layer.textAlign = "center";
					layer.textBaseline = "middle";
					layer.direction = /[\u0590-\u08FF]/.test(letters.content) ? "rtl" : "ltr";
					layer.fillStyle = "#000";
					layer.fillText(letters.content, width / 2, height / 2);
					layer.globalCompositeOperation = "source-over";
				}),
		});
	});

	for (const glass of plan.glass ?? []) {
		if (time >= glass.start && time < glass.start + glass.seconds) drawGlass(ctx, glass, width, height);
	}

	for (const { text, params } of texts) {
		const local = time - text.start;
		if (local < 0 || local >= text.seconds) continue;
		const frame = motionAt(text.motion, local, text.seconds);
		const opacity = Math.min(1, Math.max(0, frame.opacity ?? 1));
		if (opacity <= 0.01) continue;
		if (isTurned(frame)) {
			// Written in the middle of a sheet of its own, which is then turned.
			const sheet = document.createElement("canvas");
			sheet.width = width;
			sheet.height = height;
			const own = sheet.getContext("2d");
			if (!own) continue;
			drawText({ ctx: own, params, canvas: plan.canvas, x: width / 2, y: height / 2, scale });
			ctx.save();
			ctx.globalAlpha = opacity;
			drawTurned({ ctx, picture: sheet, frame: { ...frame, dy: (frame.dy ?? 0) + (text.y ?? 0.5) - 0.5 }, width, height });
			ctx.restore();
			continue;
		}
		ctx.save();
		ctx.globalAlpha = opacity;
		const x = width / 2 + (frame.dx ?? 0) * width;
		const y = (text.y ?? 0.5) * height + (frame.dy ?? 0) * height;
		ctx.translate(x, y);
		ctx.rotate(((frame.rotate ?? 0) * Math.PI) / 180);
		const zoom = frame.scale ?? 1;
		ctx.scale(zoom * (frame.scaleX ?? 1), zoom * (frame.scaleY ?? 1));
		drawText({ ctx, params, canvas: plan.canvas, x: 0, y: 0, scale });
		ctx.restore();
	}
}
