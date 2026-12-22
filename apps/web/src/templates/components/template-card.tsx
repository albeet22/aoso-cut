// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useNearViewport } from "@/hooks/use-near-viewport";
import { LibraryCard } from "@/library/components/library-card";
import type { OwnPictures } from "@/preview-art/frames";
import { scene } from "@/preview-art/scenes";
import type { ProjectTemplate, TemplateOptions } from "@/templates/definitions";
import { drawPlan, type ReadyPlan, readyPlan } from "@/templates/preview";
import { cn } from "@/utils/ui";

/** Enough clips to show every transition it uses. */
const PREVIEW_CLIPS = 4;

function hash(text: string): number {
	let value = 0;
	for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
	return value;
}

/** The person's own pictures, a different one first on each card; or scenes that suit the template. */
function picturesFor(template: ProjectTemplate, own: OwnPictures): HTMLCanvasElement[] {
	if (own.list.length === 0) return template.scenes.map(scene);
	const first = hash(template.id) % own.list.length;
	return [...own.list.slice(first), ...own.list.slice(0, first)];
}

/** Names one way of showing a template: which, in what frame, in which language. */
const lookKey = (template: ProjectTemplate, { canvas, arabic }: TemplateOptions) =>
	`${template.id}:${canvas.width}x${canvas.height}:${arabic ? "ar" : "en"}`;

/** A template's plan, ready to draw, once its card is near the screen. */
function useReadyPlan(template: ProjectTemplate, options: TemplateOptions, wanted: boolean): ReadyPlan | null {
	const { canvas, arabic } = options;
	const key = lookKey(template, options);
	const [ready, setReady] = useState<{ key: string; plan: ReadyPlan } | null>(null);
	useEffect(() => {
		if (!wanted) return;
		let live = true;
		const count = Math.max(template.min, Math.min(PREVIEW_CLIPS, template.max));
		void readyPlan(template.build(count, { canvas: { width: canvas.width, height: canvas.height }, arabic })).then((plan) => {
			if (live) setReady({ key, plan });
		});
		return () => {
			live = false;
		};
	}, [template, canvas.width, canvas.height, arabic, key, wanted]);
	// Until the new one is ready, not the one for the frame before.
	return ready?.key === key ? ready.plan : null;
}

/** Draws the template: its title moment, or all of it, over and over, while `playing`. */
function useTemplatePicture({
	canvasRef,
	template,
	options,
	own,
	side,
	playing,
	near,
}: {
	canvasRef: RefObject<HTMLCanvasElement | null>;
	template: ProjectTemplate;
	options: TemplateOptions;
	own: OwnPictures | null;
	/** Pixels along the canvas's longer side. */
	side: number;
	playing: boolean;
	near: boolean;
}): void {
	const ready = useReadyPlan(template, options, near);
	const pictures = useMemo(() => (own ? picturesFor(template, own) : []), [template, own]);

	useQueuedPreview({
		canvasRef,
		key: `template:${lookKey(template, options)}:${side}:${own?.key ?? ""}`,
		enabled: near && !playing && ready !== null && pictures.length > 0,
		draw: (canvas) => {
			const ctx = canvas.getContext("2d");
			if (ctx && ready) drawPlan({ ctx, ready, pictures, time: ready.poster });
		},
	});

	useEffect(() => {
		const ctx = canvasRef.current?.getContext("2d");
		if (!ctx || !playing || !ready || pictures.length === 0) return;
		let raf = 0;
		let last = 0;
		const started = performance.now();
		const loop = (now: number) => {
			raf = requestAnimationFrame(loop);
			// 30 pictures a second, like the video.
			if (now - last < 30) return;
			last = now;
			drawPlan({ ctx, ready, pictures, time: ((now - started) / 1000) % ready.seconds });
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	}, [canvasRef, playing, ready, pictures]);
}

const CARD_SIDE = 320;
const PLAYER_SIDE = 480;

function pixels({ width, height }: { width: number; height: number }, side: number): { width: number; height: number } {
	const scale = side / Math.max(width, height);
	return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export function TemplateCard({
	template,
	options,
	own,
	selected,
	onPick,
}: {
	template: ProjectTemplate;
	options: TemplateOptions;
	own: OwnPictures | null;
	selected: boolean;
	onPick: () => void;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [hovered, setHovered] = useState(false);
	const near = useNearViewport(canvasRef);
	const size = pixels(options.canvas, CARD_SIDE);
	useTemplatePicture({ canvasRef, template, options, own, side: CARD_SIDE, playing: hovered && !selected, near });

	return (
		<div data-template-id={template.id} data-search-target={`template:${template.id}`} className="min-w-0 [&>button]:w-full">
			<LibraryCard name={template.name} active={selected} onPick={onPick} onHover={setHovered}>
				<canvas
					ref={canvasRef}
					width={size.width}
					height={size.height}
					className="block w-full rounded-sm bg-black"
					style={{ aspectRatio: `${size.width} / ${size.height}` }}
				/>
			</LibraryCard>
		</div>
	);
}

/** The chosen template, larger and playing. */
export function TemplatePlayer({
	template,
	options,
	own,
	className,
}: {
	template: ProjectTemplate;
	options: TemplateOptions;
	own: OwnPictures | null;
	className?: string;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const size = pixels(options.canvas, PLAYER_SIDE);
	const still = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
	useTemplatePicture({ canvasRef, template, options, own, side: PLAYER_SIDE, playing: !still, near: true });
	return (
		<canvas
			ref={canvasRef}
			width={size.width}
			height={size.height}
			className={cn("block rounded-sm bg-black", className)}
			style={{ aspectRatio: `${size.width} / ${size.height}` }}
		/>
	);
}
