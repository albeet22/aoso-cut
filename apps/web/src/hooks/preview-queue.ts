// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";
/**
 * Library previews (effects, transitions, text styles, titles, backgrounds)
 * are drawn a few at a time, inside a small time budget per frame, so
 * scrolling a big library never freezes. Finished previews are kept, so a
 * panel opened again shows them at once.
 */
import { type RefObject, useEffect } from "react";

const BUDGET_MS = 6;
const CACHE_LIMIT = 700;

interface Job {
	run: () => void;
	cancelled: boolean;
}

const queue: Job[] = [];
let scheduled = false;

function pump(): void {
	scheduled = false;
	const start = performance.now();
	// At least one job per frame, then as many as fit in the budget.
	do {
		const job = queue.shift();
		if (!job) break;
		if (job.cancelled) continue;
		try {
			job.run();
		} catch (error) {
			console.warn("Preview failed:", error);
		}
	} while (queue.length > 0 && performance.now() - start < BUDGET_MS);
	if (queue.length > 0) schedule();
}

function schedule(): void {
	if (scheduled) return;
	scheduled = true;
	requestAnimationFrame(() => setTimeout(pump, 0));
}

/** Runs `run` soon, after the frames already queued; returns a cancel function. */
export function queuePreview(run: () => void): () => void {
	const job: Job = { run, cancelled: false };
	queue.push(job);
	schedule();
	return () => {
		job.cancelled = true;
	};
}

const cache = new Map<string, HTMLCanvasElement>();

function remember(key: string, canvas: HTMLCanvasElement): void {
	const copy = document.createElement("canvas");
	copy.width = canvas.width;
	copy.height = canvas.height;
	copy.getContext("2d")?.drawImage(canvas, 0, 0);
	cache.delete(key);
	cache.set(key, copy);
	if (cache.size > CACHE_LIMIT) {
		const oldest = cache.keys().next().value;
		if (oldest !== undefined) cache.delete(oldest);
	}
}

/**
 * Draws a still preview into the canvas: from the cache when it was drawn
 * before, otherwise through the queue. `key` names what is drawn; `enabled`
 * is false while the card is off screen or animating (hovered).
 */
export function useQueuedPreview({
	canvasRef,
	key,
	enabled,
	draw,
	cacheable = true,
}: {
	canvasRef: RefObject<HTMLCanvasElement | null>;
	key: string;
	enabled: boolean;
	draw: (canvas: HTMLCanvasElement) => void;
	/** False while what is drawn may still change (a font still loading). */
	cacheable?: boolean;
}): void {
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !enabled) return;
		const cached = cache.get(key);
		if (cached) {
			// Same card, same size: some cards size their canvas while drawing.
			if (canvas.width !== cached.width) canvas.width = cached.width;
			if (canvas.height !== cached.height) canvas.height = cached.height;
			const ctx = canvas.getContext("2d");
			ctx?.clearRect(0, 0, canvas.width, canvas.height);
			ctx?.drawImage(cached, 0, 0);
			return;
		}
		return queuePreview(() => {
			if (!canvas.isConnected) return;
			draw(canvas);
			if (cacheable) remember(key, canvas);
		});
		// `draw` is described by `key`.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [canvasRef, key, enabled, cacheable]);
}
