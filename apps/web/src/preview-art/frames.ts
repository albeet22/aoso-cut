// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useMemo, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";

/**
 * The pictures inside the preview cards of effects, transitions and
 * animations. They are the person's own footage, so a card shows what it will
 * really do; until there is any, two frames of a film leader stand in.
 */

export const FRAME_WIDTH = 320;
export const FRAME_HEIGHT = 180;

/** Muted patches, like the test chart at the head of a reel. */
const PATCHES = ["#b5483c", "#c08a2d", "#5f8a4e", "#2f7f7a", "#4d63a6", "#a3485a"];

const leaders = new Map<number, HTMLCanvasElement>();

/** A countdown frame: cross hairs, two rings, a sweep, a numeral and colour patches. */
export function filmLeader(numeral: 2 | 3): HTMLCanvasElement {
	const cached = leaders.get(numeral);
	if (cached) return cached;
	const canvas = document.createElement("canvas");
	canvas.width = FRAME_WIDTH;
	canvas.height = FRAME_HEIGHT;
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;
	const w = FRAME_WIDTH;
	const h = FRAME_HEIGHT;
	const light = numeral === 3;
	const paper = light ? "#c9c6bd" : "#4b4a46";
	const ink = light ? "#1d1d1c" : "#eceae4";
	const cx = w / 2;
	const cy = h * 0.45;

	ctx.fillStyle = paper;
	ctx.fillRect(0, 0, w, h);
	// The sweep that turns once a second.
	ctx.fillStyle = light ? "#aeaba2" : "#383734";
	ctx.beginPath();
	ctx.moveTo(cx, cy);
	ctx.arc(cx, cy, w, -Math.PI / 2, light ? Math.PI * 0.15 : Math.PI * 0.85);
	ctx.closePath();
	ctx.fill();
	ctx.strokeStyle = ink;
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo(0, cy);
	ctx.lineTo(w, cy);
	ctx.moveTo(cx, 0);
	ctx.lineTo(cx, h);
	ctx.stroke();
	ctx.lineWidth = 3;
	for (const radius of [h * 0.3, h * 0.37]) {
		ctx.beginPath();
		ctx.arc(cx, cy, radius, 0, Math.PI * 2);
		ctx.stroke();
	}
	const patch = w / PATCHES.length;
	PATCHES.forEach((color, i) => {
		ctx.fillStyle = color;
		ctx.fillRect(Math.floor(i * patch), h * 0.89, Math.ceil(patch), h * 0.11 + 1);
	});
	ctx.fillStyle = ink;
	ctx.font = `700 ${Math.round(h * 0.46)}px "Arial Narrow", Arial, sans-serif`;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText(String(numeral), cx, cy + h * 0.025);
	leaders.set(numeral, canvas);
	return canvas;
}

/** Fills a 16:9 frame with a picture, cropping what doesn't fit. */
function coverFrame(image: HTMLImageElement): HTMLCanvasElement | null {
	if (!image.naturalWidth || !image.naturalHeight) return null;
	const canvas = document.createElement("canvas");
	canvas.width = FRAME_WIDTH;
	canvas.height = FRAME_HEIGHT;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	const scale = Math.max(FRAME_WIDTH / image.naturalWidth, FRAME_HEIGHT / image.naturalHeight);
	const w = image.naturalWidth * scale;
	const h = image.naturalHeight * scale;
	ctx.drawImage(image, (FRAME_WIDTH - w) / 2, (FRAME_HEIGHT - h) / 2, w, h);
	return canvas;
}

const loaded = new Map<string, HTMLCanvasElement>();

async function loadFrame(url: string): Promise<HTMLCanvasElement | null> {
	const known = loaded.get(url);
	if (known) return known;
	const image = new Image();
	image.src = url;
	try {
		await image.decode();
	} catch {
		return null;
	}
	const frame = coverFrame(image);
	if (frame) {
		if (loaded.size > 24) loaded.clear();
		loaded.set(url, frame);
	}
	return frame;
}

/** Pictures of the first different clips, on the timeline or else in the library. */
function footageUrls(editor: EditorCore, limit = 2): string {
	const assets = editor.media.getAssets();
	const pictureOf = (id: string): string | null => {
		const asset = assets.find((a) => a.id === id);
		if (!asset || asset.type === "audio") return null;
		return asset.thumbnailUrl ?? (asset.type === "image" ? (asset.url ?? null) : null);
	};
	const scene = editor.scenes.getActiveSceneOrNull();
	const used = (scene?.tracks.main.elements ?? []).flatMap((element) => ("mediaId" in element ? [element.mediaId] : []));
	const urls: string[] = [];
	for (const id of [...used, ...assets.map((a) => a.id)]) {
		const url = pictureOf(id);
		if (url && !urls.includes(url)) urls.push(url);
		if (urls.length === limit) break;
	}
	return urls.join("\n");
}

export interface PreviewFrames {
	a: HTMLCanvasElement;
	b: HTMLCanvasElement;
	/** Changes when the pictures do; goes into the preview cache's keys. */
	key: string;
}

export function usePreviewFrames(): PreviewFrames | null {
	const urls = useEditor((e) => footageUrls(e));
	const [frames, setFrames] = useState<PreviewFrames | null>(null);
	const list = useMemo(() => (urls ? urls.split("\n") : []), [urls]);
	useEffect(() => {
		let cancelled = false;
		void Promise.all(list.map(loadFrame)).then((found) => {
			if (cancelled) return;
			const real = found.filter((f): f is HTMLCanvasElement => f !== null);
			setFrames({ a: real[0] ?? filmLeader(3), b: real[1] ?? filmLeader(2), key: real.length > 0 ? urls : "leader" });
		});
		return () => {
			cancelled = true;
		};
	}, [list, urls]);
	return frames;
}

/** Long enough for the biggest card on a sharp screen. */
const PICTURE_SIDE = 640;
const pictures = new Map<string, HTMLCanvasElement>();

/** The picture in its own shape, no larger than a card needs. */
async function loadPicture(url: string): Promise<HTMLCanvasElement | null> {
	const known = pictures.get(url);
	if (known) return known;
	const image = new Image();
	image.src = url;
	try {
		await image.decode();
	} catch {
		return null;
	}
	if (!image.naturalWidth || !image.naturalHeight) return null;
	const scale = Math.min(1, PICTURE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
	canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
	canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
	if (pictures.size > 24) pictures.clear();
	pictures.set(url, canvas);
	return canvas;
}

export interface OwnPictures {
	list: HTMLCanvasElement[];
	/** Changes when the pictures do. */
	key: string;
}

/** Up to `limit` of the person's own pictures; an empty list while there are none. Null until known. */
export function useOwnPictures(limit: number): OwnPictures | null {
	const urls = useEditor((e) => footageUrls(e, limit));
	const [found, setFound] = useState<OwnPictures | null>(null);
	useEffect(() => {
		let cancelled = false;
		void Promise.all(urls ? urls.split("\n").map(loadPicture) : []).then((all) => {
			if (cancelled) return;
			setFound({ list: all.filter((picture): picture is HTMLCanvasElement => picture !== null), key: urls });
		});
		return () => {
			cancelled = true;
		};
	}, [urls]);
	return found;
}
