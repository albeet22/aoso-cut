// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Photo slideshow plan (pure, tested): how long each photo stays, which way the
 * camera drifts over it (Ken Burns), and which transition leads into it.
 */
export type SlideMotion = "kenburns" | "zoom" | "none";

export interface SlideshowOptions {
	count: number;
	/** Wanted seconds per photo. */
	seconds: number;
	/** Snap each photo to whole bars of music at this tempo. */
	bpm?: number | null;
	motion: SlideMotion;
	/** A transition id, "mixed", or "none". */
	transition: string;
	transitionSeconds: number;
}

export interface CameraPose {
	/** Multiple of the cover scale (1 = just fills the frame). */
	zoom: number;
	/** Centre offset as a fraction of the spare picture on each side (-1..1). */
	x: number;
	y: number;
}

export interface SlidePlan {
	start: number;
	seconds: number;
	from: CameraPose;
	to: CameraPose;
	transition?: { type: string; duration: number };
}

const MIXED = ["dissolve", "zoom-in", "slide-left", "dip-black", "circle", "push-up", "flash-zoom", "slide-right"];

export const SLIDE_TRANSITIONS = [
	{ id: "mixed", label: "Mixed" },
	{ id: "dissolve", label: "Dissolve" },
	{ id: "zoom-in", label: "Zoom" },
	{ id: "slide-left", label: "Slide" },
	{ id: "dip-black", label: "Fade through black" },
	{ id: "flash-zoom", label: "Flash" },
	{ id: "none", label: "None" },
] as const;

/** Seconds per photo; with a tempo, whole bars (4 beats) so cuts land on the beat. */
export function slideSeconds(options: Pick<SlideshowOptions, "seconds" | "bpm">): number {
	const wanted = Math.max(0.5, options.seconds);
	if (!options.bpm || options.bpm <= 0) return wanted;
	const bar = (60 / options.bpm) * 4;
	const halfBars = Math.max(1, Math.round(wanted / (bar / 2)));
	return (halfBars * bar) / 2;
}

/** Six camera moves taken in turn, so neighbouring photos never move the same way. */
const KEN_BURNS: Array<[CameraPose, CameraPose]> = [
	[
		{ zoom: 1.0, x: 0, y: 0 },
		{ zoom: 1.18, x: 0.2, y: -0.2 },
	],
	[
		{ zoom: 1.15, x: -1, y: 0 },
		{ zoom: 1.15, x: 1, y: 0 },
	],
	[
		{ zoom: 1.2, x: 0, y: 0.3 },
		{ zoom: 1.0, x: 0, y: 0 },
	],
	[
		{ zoom: 1.15, x: 0, y: 1 },
		{ zoom: 1.15, x: 0, y: -1 },
	],
	[
		{ zoom: 1.15, x: 1, y: 0 },
		{ zoom: 1.15, x: -1, y: 0 },
	],
	[
		{ zoom: 1.05, x: -0.3, y: 0.3 },
		{ zoom: 1.22, x: 0.3, y: -0.3 },
	],
];

export function cameraMove(motion: SlideMotion, index: number): [CameraPose, CameraPose] {
	if (motion === "none") return [{ zoom: 1, x: 0, y: 0 }, { zoom: 1, x: 0, y: 0 }];
	if (motion === "zoom") {
		return index % 2 === 0
			? [{ zoom: 1, x: 0, y: 0 }, { zoom: 1.15, x: 0, y: 0 }]
			: [{ zoom: 1.15, x: 0, y: 0 }, { zoom: 1, x: 0, y: 0 }];
	}
	return KEN_BURNS[index % KEN_BURNS.length];
}

export function slideTransition(choice: string, index: number, seconds: number, slide: number) {
	if (index === 0 || choice === "none") return undefined;
	const type = choice === "mixed" ? MIXED[(index - 1) % MIXED.length] : choice;
	return { type, duration: Math.min(seconds, slide * 0.45) };
}

export function planSlideshow(options: SlideshowOptions): SlidePlan[] {
	const seconds = slideSeconds(options);
	return Array.from({ length: Math.max(0, options.count) }, (_, i) => {
		const [from, to] = cameraMove(options.motion, i);
		const transition = slideTransition(options.transition, i, options.transitionSeconds, seconds);
		return { start: i * seconds, seconds, from, to, ...(transition && { transition }) };
	});
}

/**
 * Element transform for a pose: scale relative to "contain", and the centre
 * offset in canvas pixels, kept inside the picture so no edge shows.
 */
export function poseTransform(
	pose: CameraPose,
	canvas: { width: number; height: number },
	source: { width: number; height: number },
): { scale: number; x: number; y: number } {
	const contain = Math.min(canvas.width / source.width, canvas.height / source.height);
	const cover = Math.max(canvas.width / source.width, canvas.height / source.height);
	const scale = (cover / contain) * pose.zoom;
	const shownW = source.width * contain * scale;
	const shownH = source.height * contain * scale;
	const spareX = Math.max(0, (shownW - canvas.width) / 2);
	const spareY = Math.max(0, (shownH - canvas.height) / 2);
	return { scale, x: Math.round(pose.x * spareX), y: Math.round(pose.y * spareY) };
}
