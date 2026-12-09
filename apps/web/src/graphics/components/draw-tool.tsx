// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, PencilEdit01Icon, Tick02Icon, Undo02Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { buildGraphicElement } from "@/timeline/element-utils";
import { mediaTimeFromSeconds } from "@/wasm";
import { cn } from "@/utils/ui";
import type { Point } from "@/graphics/definitions/annotations";
import { drawingParams } from "@/graphics/drawing";

const COLORS = ["#ff3b30", "#ffd60a", "#34c759", "#0a84ff", "#ffffff", "#111111"];
const PENS = [
	{ id: "pen", label: "Pen" },
	{ id: "marker", label: "Marker" },
	{ id: "neon", label: "Neon" },
] as const;
const SIZES = [4, 8, 14, 24];

/** Preview-toolbar button: draw on top of the video; the drawing becomes a clip. */
export function DrawButton() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button variant="text" size="icon" aria-label="Draw" title="Draw on the video" onClick={() => setOpen(true)}>
				<HugeiconsIcon icon={PencilEdit01Icon} />
			</Button>
			{open && <DrawOverlay onClose={() => setOpen(false)} />}
		</>
	);
}

function DrawOverlay({ onClose }: { onClose: () => void }) {
	const editor = useEditor();
	const canvasSize = editor.project.getActive().settings.canvasSize;
	const [rect, setRect] = useState<DOMRect | null>(null);
	const [strokes, setStrokes] = useState<Point[][]>([]);
	const [color, setColor] = useState(COLORS[0]);
	const [pen, setPen] = useState<(typeof PENS)[number]["id"]>("pen");
	const [size, setSize] = useState(SIZES[1]);
	const [animate, setAnimate] = useState(true);
	const drawing = useRef<Point[] | null>(null);
	const surface = useRef<HTMLCanvasElement>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		const target = document.querySelector("[data-preview-canvas]");
		if (!target) {
			toast.error("The preview isn't visible");
			onCloseRef.current();
			return;
		}
		editor.playback.pause();
		setRect(target.getBoundingClientRect());
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onCloseRef.current();
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
				event.preventDefault();
				event.stopPropagation();
				setStrokes((all) => all.slice(0, -1));
			}
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [editor]);

	// Canvas pixels per screen pixel.
	const ratio = rect ? canvasSize.width / rect.width : 1;

	useEffect(() => {
		const el = surface.current;
		if (!el || !rect) return;
		const dpr = window.devicePixelRatio || 1;
		el.width = Math.round(rect.width * dpr);
		el.height = Math.round(rect.height * dpr);
		const ctx = el.getContext("2d");
		if (!ctx) return;
		ctx.setTransform(dpr / ratio, 0, 0, dpr / ratio, 0, 0);
		ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);
		ctx.lineCap = pen === "marker" ? "square" : "round";
		ctx.lineJoin = "round";
		ctx.strokeStyle = color;
		ctx.fillStyle = color;
		ctx.lineWidth = size * (Math.min(canvasSize.width, canvasSize.height) / 1080);
		ctx.globalAlpha = pen === "marker" ? 0.45 : 1;
		ctx.shadowColor = pen === "neon" ? color : "transparent";
		ctx.shadowBlur = pen === "neon" ? ctx.lineWidth * 1.6 : 0;
		const all = drawing.current ? [...strokes, drawing.current] : strokes;
		for (const stroke of all) {
			if (stroke.length === 1) {
				ctx.beginPath();
				ctx.arc(stroke[0].x, stroke[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
				ctx.fill();
				continue;
			}
			ctx.beginPath();
			stroke.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
			ctx.stroke();
		}
	});
	const [, redraw] = useState(0);

	if (!rect) return null;

	const toCanvas = (event: React.PointerEvent): Point => ({
		x: (event.clientX - rect.left) * ratio,
		y: (event.clientY - rect.top) * ratio,
	});

	const finish = () => {
		const thickness = size * (Math.min(canvasSize.width, canvasSize.height) / 1080);
		const params = drawingParams({ strokes, thickness }, canvasSize);
		if (!params) {
			onClose();
			return;
		}
		const element = buildGraphicElement({
			definitionId: "drawing",
			name: "Drawing",
			startTime: editor.playback.getCurrentTime(),
			params: { ...params, color, pen, drawIn: animate ? 0.8 : 0 },
		});
		editor.timeline.insertElement({
			placement: { mode: "auto" },
			element: { ...element, duration: mediaTimeFromSeconds({ seconds: 5 }) },
		});
		toast.success("Drawing added", { description: "It's a clip on the timeline: move, resize or recolour it." });
		onClose();
	};

	return createPortal(
		<>
			<canvas
				ref={surface}
				data-draw-surface
				className="fixed z-[300] cursor-crosshair touch-none"
				style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
				onPointerDown={(event) => {
					if (event.button !== 0) return;
					event.currentTarget.setPointerCapture(event.pointerId);
					drawing.current = [toCanvas(event)];
					redraw((n) => n + 1);
				}}
				onPointerMove={(event) => {
					const current = drawing.current;
					if (!current) return;
					const p = toCanvas(event);
					const last = current[current.length - 1];
					if (Math.hypot(p.x - last.x, p.y - last.y) < 2 * ratio) return;
					current.push(p);
					redraw((n) => n + 1);
				}}
				onPointerUp={() => {
					const done = drawing.current;
					drawing.current = null;
					if (done) setStrokes((all) => [...all, done]);
				}}
				onContextMenu={(event) => {
					event.preventDefault();
					onClose();
				}}
			/>
			<div
				data-rtl-region
				className="bg-background/95 fixed z-[301] flex items-center gap-2 rounded-lg border p-1.5 shadow-lg"
				style={{ left: rect.left + rect.width / 2, top: Math.max(8, rect.top - 52), transform: "translateX(-50%)" }}
			>
				<div className="flex gap-1">
					{COLORS.map((c) => (
						<button
							key={c}
							type="button"
							aria-label={c}
							onClick={() => setColor(c)}
							className={cn("size-5 rounded-full border", color === c && "ring-primary ring-2 ring-offset-1")}
							style={{ background: c }}
						/>
					))}
				</div>
				<div className="bg-border h-5 w-px" />
				{PENS.map((p) => (
					<button
						key={p.id}
						type="button"
						onClick={() => setPen(p.id)}
						className={cn("rounded px-1.5 py-0.5 text-xs", pen === p.id ? "bg-primary/15 text-primary" : "hover:bg-accent")}
					>
						{p.label}
					</button>
				))}
				<div className="bg-border h-5 w-px" />
				{SIZES.map((s) => (
					<button
						key={s}
						type="button"
						aria-label={`Size ${s}`}
						onClick={() => setSize(s)}
						className={cn("flex size-6 items-center justify-center rounded", size === s ? "bg-primary/15" : "hover:bg-accent")}
					>
						<span className="rounded-full bg-current" style={{ width: Math.min(16, s), height: Math.min(16, s) }} />
					</button>
				))}
				<div className="bg-border h-5 w-px" />
				<label className="flex items-center gap-1 text-xs">
					<input type="checkbox" checked={animate} onChange={(e) => setAnimate(e.target.checked)} />
					Animate
				</label>
				<Button size="icon" variant="text" aria-label="Undo" disabled={strokes.length === 0} onClick={() => setStrokes((all) => all.slice(0, -1))}>
					<HugeiconsIcon icon={Undo02Icon} />
				</Button>
				<Button size="icon" variant="text" aria-label="Cancel" onClick={onClose}>
					<HugeiconsIcon icon={Cancel01Icon} />
				</Button>
				<Button size="sm" aria-label="Done" disabled={strokes.length === 0} onClick={finish}>
					<HugeiconsIcon icon={Tick02Icon} />
					Done
				</Button>
			</div>
		</>,
		document.body,
	);
}
