// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Titles are drawn for a wide (16:9) frame. On a tall or square one their
 * boxes would shrink with the width while their letters grew with the height,
 * so there the whole title is laid out again: scaled as one piece, kept off
 * the edges, with letters no wider than the box they sit in.
 */
import type { TitleBoxLayer, TitleLayer, TitleTextLayer } from "./definitions";

type Canvas = { width: number; height: number };
interface Rect {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const DESIGN = { width: 1920, height: 1080 };
/** Letters keep about the size in pixels that they have on a 1080p frame. */
const LARGEST = 1.75;
const MARGIN = 0.055;
/** Phone apps put their own buttons over the bottom of a tall video. */
const TALL_BOTTOM = 0.16;

const isWide = (layer: TitleBoxLayer) => layer.w >= 0.98;
const isHigh = (layer: TitleBoxLayer) => layer.h >= 0.98;

/** The text's height in the design; text sizes count 90 as the frame's height. */
const letterHeight = (layer: TitleTextLayer) => (layer.size / 90) * DESIGN.height;

function rectOf(layer: TitleLayer, widthOf: (layer: TitleTextLayer) => number): Rect {
	const w = layer.kind === "box" ? layer.w * DESIGN.width : widthOf(layer);
	const h = layer.kind === "box" ? layer.h * DESIGN.height : letterHeight(layer) * 1.1;
	const x = layer.x * DESIGN.width;
	const y = layer.y * DESIGN.height;
	return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
}

const holds = (outer: Rect, x: number, y: number) => x >= outer.left && x <= outer.right && y >= outer.top && y <= outer.bottom;
const clamp = (value: number, min: number, max: number) => (min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value)));

/**
 * The title's layers for a frame of this shape, in the same units as the
 * design (shares of the frame). `widthOf` measures a text at its design size,
 * in pixels on a 1080p frame.
 */
export function placeTitle({
	layers,
	canvas,
	widthOf,
}: {
	layers: TitleLayer[];
	canvas: Canvas;
	widthOf: (layer: TitleTextLayer) => number;
}): TitleLayer[] {
	const { width: W, height: H } = canvas;
	if (W / H > 1.7) return layers;

	const rects = new Map(layers.map((layer) => [layer, rectOf(layer, widthOf)]));
	// Backgrounds that fill the frame say nothing about where the title sits.
	const pieces = layers.filter((layer) => layer.kind === "text" || !(isWide(layer) || isHigh(layer)));
	if (pieces.length === 0) return layers;
	const group: Rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
	for (const piece of pieces) {
		const r = rects.get(piece) as Rect;
		group.left = Math.min(group.left, r.left);
		group.right = Math.max(group.right, r.right);
		group.top = Math.min(group.top, r.top);
		group.bottom = Math.max(group.bottom, r.bottom);
	}
	// Words centred in the design stay centred, with room for what stands beside them.
	if (pieces.some((piece) => piece.kind === "text" && Math.abs(piece.x) < 0.001)) {
		group.right = Math.max(-group.left, group.right);
		group.left = -group.right;
	}
	const cx = (group.left + group.right) / 2;
	const cy = (group.top + group.bottom) / 2;
	const room = W * (1 - MARGIN * 2);

	const largest = (W / DESIGN.width) * LARGEST;
	const across = Math.min(largest, room / (group.right - group.left), (H * 0.6) / (group.bottom - group.top));
	// A wide bar leaves its letters small: let them, and the bar's height, grow
	// again as far as each text still fits its box.
	const boxes = layers.filter((layer): layer is TitleBoxLayer => layer.kind === "box");
	const boxAround = (text: TitleTextLayer) => {
		const x = text.x * DESIGN.width;
		const y = text.y * DESIGN.height;
		return boxes
			.filter((box) => !isWide(box) && !isHigh(box) && holds(rects.get(box) as Rect, x, y))
			.sort((a, b) => a.w * a.h - b.w * b.h)[0];
	};
	const halfW = ((group.right - group.left) / 2) * across;
	const centreX = clamp((cx / DESIGN.width) * W, -W / 2 + W * MARGIN + halfW, W / 2 - W * MARGIN - halfW);
	const placeX = (layer: TitleLayer) => centreX + (layer.x * DESIGN.width - cx) * across;
	let grow = Math.min(1.8, largest / across, (H * 0.6) / ((group.bottom - group.top) * across));
	for (const layer of layers) {
		if (layer.kind !== "text") continue;
		const box = boxAround(layer);
		// Text beside something else has less room on its own side.
		const available = box ? box.w * DESIGN.width * across * 0.94 : room - 2 * Math.abs(placeX(layer));
		grow = Math.min(grow, available / (widthOf(layer) * across));
	}
	const down = across * Math.max(grow, 0.5);

	const halfH = ((group.bottom - group.top) / 2) * down;
	const bottom = H > W * 1.2 ? TALL_BOTTOM : MARGIN;
	const centreY = clamp((cy / DESIGN.height) * H, -H / 2 + H * MARGIN + halfH, H / 2 - H * bottom - halfH);

	const texts = layers.filter((layer): layer is TitleTextLayer => layer.kind === "text");
	return layers.map((layer) => {
		const x = placeX(layer) / W;
		const y = (centreY + (layer.y * DESIGN.height - cy) * down) / H;
		if (layer.kind === "text") {
			return { ...layer, x, y, size: (layer.size * DESIGN.height * down) / H, spacing: (layer.spacing ?? 0) * down };
		}
		const rect = rects.get(layer) as Rect;
		const holdsText = texts.some((text) => holds(rect, text.x * DESIGN.width, text.y * DESIGN.height));
		const tall = holdsText || isWide(layer) ? down : across;
		return {
			...layer,
			x: isWide(layer) ? layer.x : x,
			y: isHigh(layer) ? layer.y : y,
			w: isWide(layer) ? layer.w : (layer.w * DESIGN.width * across) / W,
			h: isHigh(layer) ? layer.h : (layer.h * DESIGN.height * tall) / H,
			radius: layer.radius === undefined ? undefined : layer.radius * tall,
		};
	});
}
