// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, ChartHistogramIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";
import { histogram, vectorTarget, vectorscope, waveform } from "../compute";

type Kind = "histogram" | "waveform" | "vectorscope";

const KINDS: Array<{ id: Kind; label: string }> = [
	{ id: "histogram", label: "Histogram" },
	{ id: "waveform", label: "Waveform" },
	{ id: "vectorscope", label: "Vectorscope" },
];

const W = 288;
const H = 168;
const SAMPLE = 240;

export function ScopesButton() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button
				variant={open ? "secondary" : "text"}
				size="icon"
				aria-label="Scopes"
				title="Colour scopes"
				onClick={() => setOpen((v) => !v)}
			>
				<HugeiconsIcon icon={ChartHistogramIcon} />
			</Button>
			{open && <ScopesPanel onClose={() => setOpen(false)} />}
		</>
	);
}

/** Fills image data with the panel's dark background (putImageData doesn't blend). */
function opaque(image: ImageData) {
	for (let i = 0; i < image.data.length; i += 4) image.data.set([11, 11, 13, 255], i);
}

function drawHistogram(ctx: CanvasRenderingContext2D, pixels: Uint8ClampedArray) {
	const h = histogram(pixels);
	let peak = 1;
	for (const channel of [h.r, h.g, h.b]) for (let i = 1; i < 255; i++) peak = Math.max(peak, channel[i]);
	ctx.globalCompositeOperation = "lighter";
	const channels: Array<[Uint32Array, string]> = [
		[h.r, "rgba(255,60,60,0.75)"],
		[h.g, "rgba(60,255,90,0.75)"],
		[h.b, "rgba(70,120,255,0.8)"],
	];
	for (const [channel, color] of channels) {
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.moveTo(0, H);
		for (let i = 0; i < 256; i++) ctx.lineTo((i / 255) * W, H - Math.min(1, channel[i] / peak) * (H - 4));
		ctx.lineTo(W, H);
		ctx.closePath();
		ctx.fill();
	}
	ctx.globalCompositeOperation = "source-over";
}

function drawWaveform(ctx: CanvasRenderingContext2D, pixels: Uint8ClampedArray, width: number, height: number) {
	const rows = H;
	const data = waveform(pixels, width, height, W, rows);
	const image = ctx.createImageData(W, rows);
	opaque(image);
	const gain = (W * rows) / Math.max(1, width * height) * 6;
	for (let i = 0; i < data.length; i++) {
		const v = Math.min(255, Math.sqrt(data[i] * gain) * 90);
		if (v > 0) image.data.set([11 + v * 0.55, 11 + v, 13 + v * 0.6, 255], i * 4);
	}
	ctx.putImageData(image, 0, 0);
	ctx.strokeStyle = "rgba(255,255,255,0.15)";
	ctx.fillStyle = "rgba(255,255,255,0.45)";
	ctx.font = "9px sans-serif";
	for (const level of [0, 25, 50, 75, 100]) {
		const y = Math.round((1 - level / 100) * (rows - 1)) + 0.5;
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(W, y);
		ctx.stroke();
		ctx.fillText(String(level), 2, Math.max(9, y - 2));
	}
}

function drawVectorscope(ctx: CanvasRenderingContext2D, pixels: Uint8ClampedArray) {
	const size = H;
	const left = (W - size) / 2;
	const data = vectorscope(pixels, size);
	const image = ctx.createImageData(size, size);
	opaque(image);
	const total = pixels.length / 4;
	for (let i = 0; i < data.length; i++) {
		if (data[i] === 0) continue;
		const x = i % size;
		const y = Math.floor(i / size);
		const v = Math.min(255, 60 + Math.sqrt(data[i] / total) * 2600);
		// Tint each dot with the hue it stands for.
		const u = (x / (size - 1) - 0.5) * 2;
		const w = (0.5 - y / (size - 1)) * 2;
		image.data.set([v * (0.6 + w * 0.4), v * (0.75 - (u + w) * 0.2), v * (0.6 + u * 0.4), 255], i * 4);
	}
	ctx.putImageData(image, left, 0);
	ctx.strokeStyle = "rgba(255,255,255,0.2)";
	ctx.beginPath();
	ctx.arc(left + size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
	ctx.moveTo(left + size / 2, 0);
	ctx.lineTo(left + size / 2, size);
	ctx.moveTo(left, size / 2);
	ctx.lineTo(left + size, size / 2);
	ctx.stroke();
	// Skin-tone line (about 123° on the scope).
	ctx.strokeStyle = "rgba(255,200,150,0.35)";
	ctx.beginPath();
	ctx.moveTo(left + size / 2, size / 2);
	ctx.lineTo(left + size / 2 - size * 0.27, size / 2 - size * 0.4);
	ctx.stroke();
	ctx.font = "9px sans-serif";
	const targets: Array<[string, number, number, number]> = [
		["R", 0.75, 0, 0],
		["G", 0, 0.75, 0],
		["B", 0, 0, 0.75],
		["Y", 0.75, 0.75, 0],
		["C", 0, 0.75, 0.75],
		["M", 0.75, 0, 0.75],
	];
	for (const [name, r, g, b] of targets) {
		const t = vectorTarget(r, g, b);
		const x = left + t.x * size;
		const y = t.y * size;
		ctx.strokeStyle = "rgba(255,255,255,0.5)";
		ctx.strokeRect(x - 4, y - 4, 8, 8);
		ctx.fillStyle = "rgba(255,255,255,0.6)";
		ctx.fillText(name, x + 6, y + 3);
	}
}

function ScopesPanel({ onClose }: { onClose: () => void }) {
	const editor = useEditor();
	const time = useEditor((e) => e.playback.getCurrentTime());
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const [kind, setKind] = useState<Kind>("waveform");
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const state = useRef({ busy: false, drawnKey: "", wantKey: "" });
	const latest = useRef({ time, tracks, kind });
	latest.current = { time, tracks, kind };
	const tracksVersion = useRef(0);
	const lastTracks = useRef(tracks);
	if (lastTracks.current !== tracks) {
		lastTracks.current = tracks;
		tracksVersion.current++;
	}
	state.current.wantKey = `${Math.round(time)}|${tracksVersion.current}|${kind}`;

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	useEffect(() => {
		let stopped = false;
		const tick = async () => {
			const s = state.current;
			// While playing, the preview owns the video decoders; update when paused.
			if (stopped || s.busy || s.wantKey === s.drawnKey || editor.playback.getIsPlaying()) return;
			s.busy = true;
			const key = s.wantKey;
			try {
				const frame = await editor.renderer.renderFrame({ time: latest.current.time, quick: true });
				const canvas = canvasRef.current;
				if (!frame || !canvas || stopped) return;
				const height = Math.max(1, Math.round((frame.height / frame.width) * SAMPLE));
				const small = document.createElement("canvas");
				small.width = SAMPLE;
				small.height = height;
				const sctx = small.getContext("2d", { willReadFrequently: true });
				const ctx = canvas.getContext("2d");
				if (!sctx || !ctx) return;
				sctx.drawImage(frame, 0, 0, SAMPLE, height);
				const pixels = sctx.getImageData(0, 0, SAMPLE, height).data;
				ctx.clearRect(0, 0, W, H);
				ctx.fillStyle = "#0b0b0d";
				ctx.fillRect(0, 0, W, H);
				const which = latest.current.kind;
				if (which === "histogram") drawHistogram(ctx, pixels);
				else if (which === "waveform") drawWaveform(ctx, pixels, SAMPLE, height);
				else drawVectorscope(ctx, pixels);
				s.drawnKey = key;
			} catch (error) {
				console.error("Scopes:", error);
				s.drawnKey = key;
			} finally {
				s.busy = false;
			}
		};
		const timer = window.setInterval(() => void tick(), 250);
		void tick();
		return () => {
			stopped = true;
			window.clearInterval(timer);
		};
	}, [editor]);

	return createPortal(
		<div
			data-scopes-panel
			className="bg-popover fixed top-16 right-4 z-[120] flex flex-col gap-2 rounded-lg p-3 shadow-xl ring-1 ring-black/10 dark:ring-white/10"
			style={{ width: W + 18 }}
		>
			<div className="flex items-center gap-1">
				{KINDS.map((item) => (
					<button
						key={item.id}
						type="button"
						aria-pressed={kind === item.id}
						onClick={() => setKind(item.id)}
						className={cn(
							"rounded-md border px-2 py-0.5 text-xs",
							kind === item.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
						)}
					>
						{item.label}
					</button>
				))}
				<button
					type="button"
					aria-label="Close scopes"
					className="text-muted-foreground hover:text-foreground ms-auto px-1 text-sm"
					onClick={onClose}
				>
					<HugeiconsIcon icon={Cancel01Icon} className="size-4" />
				</button>
			</div>
			<canvas ref={canvasRef} width={W} height={H} className="rounded" style={{ width: W, height: H }} dir="ltr" />
		</div>,
		document.body,
	);
}
