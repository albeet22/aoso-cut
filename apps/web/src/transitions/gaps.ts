// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Spins, flips and slides move both clips off the frame's edges for a moment,
 * and black showed through. Those transitions get a soft, darker copy of the
 * leaving clip behind them instead.
 */
import type { TransitionDefinition, TransitionFrame } from "./definitions";

const WIDTH = 16;
const HEIGHT = 9;
const GRID = 8;
const MOMENTS = 48;
/** An opening this thin at an edge isn't noticed (a share of the frame). */
const SLACK = 0.005;
/** The copy is gone by the end, which the arriving clip has to itself. */
const FADES_FROM = 0.8;

const isDrawn = (frame: TransitionFrame) => (frame.opacity ?? 1) > 0.001;

/** Whether a frame-filling clip, moved this way, still covers this place (from the centre). */
function covers(frame: TransitionFrame, x: number, y: number): boolean {
	// Turned away or farther back, it no longer reaches every edge.
	if (Math.abs(frame.turnX ?? 0) + Math.abs(frame.turnY ?? 0) > 1 || (frame.away ?? 0) + (frame.awayDown ?? 0) > 0.01) return false;
	const scale = frame.scale ?? 1;
	const scaleX = Math.abs(scale * (frame.scaleX ?? 1));
	const scaleY = Math.abs(scale * (frame.scaleY ?? 1));
	if (scaleX < 1e-4 || scaleY < 1e-4) return false;
	const angle = (-(frame.rotate ?? 0) * Math.PI) / 180;
	const left = x - (frame.dx ?? 0) * WIDTH;
	const top = y - (frame.dy ?? 0) * HEIGHT;
	const own = {
		x: (left * Math.cos(angle) - top * Math.sin(angle)) / scaleX,
		y: (left * Math.sin(angle) + top * Math.cos(angle)) / scaleY,
	};
	return Math.abs(own.x) <= WIDTH * (0.5 + SLACK) && Math.abs(own.y) <= HEIGHT * (0.5 + SLACK);
}

const known = new WeakMap<TransitionDefinition, boolean>();

/** Whether part of the frame is ever left empty. Fades and masks don't count: their black is meant. */
export function opensGaps(definition: TransitionDefinition): boolean {
	const answer = known.get(definition);
	if (answer !== undefined) return answer;
	let open = false;
	for (let moment = 1; moment < MOMENTS && !open; moment++) {
		const p = moment / MOMENTS;
		const clips = [definition.outgoing(p), definition.incoming(p)].filter(isDrawn);
		if (clips.length === 0) continue;
		for (let i = 0; i < (GRID + 1) ** 2 && !open; i++) {
			const x = ((i % (GRID + 1)) / GRID - 0.5) * WIDTH;
			const y = (Math.floor(i / (GRID + 1)) / GRID - 0.5) * HEIGHT;
			open = !clips.some((frame) => covers(frame, x, y));
		}
	}
	known.set(definition, open);
	return open;
}

/** How strongly the leaving clip's soft copy shows behind both clips (0 = not at all). */
export function behindAt(definition: TransitionDefinition, p: number): number {
	if (p < 0 || p >= 1 || !opensGaps(definition)) return 0;
	return p <= FADES_FROM ? 1 : (1 - p) / (1 - FADES_FROM);
}

/** Whether a clip fills the frame at rest; smaller ones (picture in picture) have nothing behind them. */
export function fillsFrame({
	transform,
	width,
	height,
	canvas,
}: {
	transform: { position: { x: number; y: number }; rotate: number };
	/** The clip's size on the canvas. */
	width: number;
	height: number;
	canvas: { width: number; height: number };
}): boolean {
	const angle = (-transform.rotate * Math.PI) / 180;
	for (const [cornerX, cornerY] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
		const x = (cornerX * canvas.width) / 2 - transform.position.x;
		const y = (cornerY * canvas.height) / 2 - transform.position.y;
		const ownX = x * Math.cos(angle) - y * Math.sin(angle);
		const ownY = x * Math.sin(angle) + y * Math.cos(angle);
		if (Math.abs(ownX) > width * (0.5 + SLACK) || Math.abs(ownY) > height * (0.5 + SLACK)) return false;
	}
	return true;
}

/** Draws the soft copy; a small canvas is enough, as it is only seen blurred. */
export function drawBehind(
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	picture: { source: CanvasImageSource; width: number; height: number },
	width: number,
	height: number,
): void {
	// Larger than the frame, so the blur's own faded edges fall outside it.
	const scale = Math.max(width / picture.width, height / picture.height) * 1.3;
	const w = picture.width * scale;
	const h = picture.height * scale;
	ctx.save();
	ctx.filter = `blur(${(Math.max(width, height) / 26).toFixed(2)}px) brightness(0.7)`;
	ctx.drawImage(picture.source, (width - w) / 2, (height - h) / 2, w, h);
	ctx.restore();
}
