// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import { loadFullFont } from "@/fonts/google-fonts";
import {
	COVER_SIZES,
	COVER_TEXT_STYLES,
	drawCover,
	type CoverPlace,
	type CoverTextStyle,
} from "@/thumbnail/cover";
import { downloadBlob } from "@/utils/browser";
import { cn } from "@/utils/ui";
import { TICKS_PER_SECOND } from "@/wasm";

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"rounded-md border px-2 py-1 text-xs",
				active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
			)}
		>
			{children}
		</button>
	);
}

/** Thumbnail maker: pick a frame, a size, a headline style; save PNG or JPG. */
export function CoverDialog({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (open: boolean) => void }) {
	const editor = useEditor();
	const project = editor.project.getActive();
	const total = editor.timeline.getTotalDuration() / TICKS_PER_SECOND;
	const [seconds, setSeconds] = useState(() => editor.playback.getCurrentTime() / TICKS_PER_SECOND);
	const [sizeId, setSizeId] = useState(() => {
		const c = project?.settings.canvasSize;
		return c && c.height > c.width ? "vertical" : "youtube";
	});
	const [headline, setHeadline] = useState(project?.metadata.name ?? "");
	const [subline, setSubline] = useState("");
	const [style, setStyle] = useState<CoverTextStyle>("bold-yellow");
	const [place, setPlace] = useState<CoverPlace>("bottom");
	const [pop, setPop] = useState(0.6);
	const [vignette, setVignette] = useState(0.4);
	const [focusX, setFocusX] = useState(0.5);
	const [frame, setFrame] = useState<HTMLCanvasElement | null>(null);
	const [fontsReady, setFontsReady] = useState(0);
	const canvas = useRef<HTMLCanvasElement>(null);
	const renderToken = useRef(0);

	useEffect(() => {
		if (!isOpen) return;
		void Promise.all(["Anton", "Cairo", "Inter"].map((family) => loadFullFont({ family }).catch(() => undefined))).then(() =>
			setFontsReady((n) => n + 1),
		);
	}, [isOpen]);

	// Render the chosen frame (debounced while dragging the time slider).
	useEffect(() => {
		if (!isOpen) return;
		const token = ++renderToken.current;
		const timer = setTimeout(async () => {
			const rendered = await editor.renderer.renderFrame({ time: Math.round(seconds * TICKS_PER_SECOND) });
			if (token === renderToken.current) setFrame(rendered);
		}, 120);
		return () => clearTimeout(timer);
	}, [isOpen, seconds, editor]);

	const size = COVER_SIZES.find((s) => s.id === sizeId) ?? COVER_SIZES[0];
	const draw = useCallback(
		(target: HTMLCanvasElement) => {
			if (!frame) return;
			drawCover(target, frame, { size, headline, subline, style, place, pop, vignette, focusX });
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[frame, size, headline, subline, style, place, pop, vignette, focusX, fontsReady],
	);

	useEffect(() => {
		if (canvas.current) draw(canvas.current);
		void document.fonts?.ready.then(() => canvas.current && draw(canvas.current));
	}, [draw]);

	const save = (type: "image/png" | "image/jpeg") => {
		const target = document.createElement("canvas");
		draw(target);
		target.toBlob(
			(blob) => {
				if (!blob) {
					toast.error("Couldn't make the image");
					return;
				}
				const name = (project?.metadata.name || "cover").replace(/[<>:"/\\|?*]/g, "-").trim();
				downloadBlob({ blob, filename: `${name} cover ${size.width}x${size.height}.${type === "image/png" ? "png" : "jpg"}` });
				toast.success("Cover saved", { description: `${Math.round(blob.size / 1024)} KB` });
			},
			type,
			0.92,
		);
	};

	const wide = size.width >= size.height;

	return (
		<Dialog open={isOpen} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-4xl" data-cover-dialog>
				<DialogHeader>
					<DialogTitle>Cover image</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-4 md:flex-row">
					<div className="flex flex-1 items-center justify-center rounded-md bg-black/80 p-2">
						{frame ? (
							<canvas
								ref={canvas}
								className="max-h-[60vh] max-w-full rounded"
								style={{ aspectRatio: `${size.width} / ${size.height}`, width: wide ? "100%" : "auto", height: wide ? "auto" : "60vh" }}
							/>
						) : (
							<p className="text-muted-foreground py-16 text-sm">Add something to the timeline first.</p>
						)}
					</div>
					<div className="flex w-full flex-col gap-3 md:w-72">
						<div className="flex flex-col gap-1.5">
							<span className="text-muted-foreground text-xs">Frame</span>
							<Slider
								value={[seconds]}
								min={0}
								max={Math.max(0.01, total)}
								step={1 / 30}
								aria-label="Frame"
								onValueChange={([v]) => setSeconds(v)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<span className="text-muted-foreground text-xs">Size</span>
							<div className="flex flex-wrap gap-1">
								{COVER_SIZES.map((s) => (
									<Chip key={s.id} active={sizeId === s.id} onClick={() => setSizeId(s.id)}>
										{s.label}
									</Chip>
								))}
							</div>
						</div>
						<div className="flex flex-col gap-1.5">
							<span className="text-muted-foreground text-xs">Headline</span>
							<Input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Big words here" />
							<Input value={subline} onChange={(e) => setSubline(e.target.value)} placeholder="Small line (optional)" />
						</div>
						<div className="flex flex-col gap-1.5">
							<span className="text-muted-foreground text-xs">Text style</span>
							<div className="flex flex-wrap gap-1">
								{COVER_TEXT_STYLES.map((s) => (
									<Chip key={s.id} active={style === s.id} onClick={() => setStyle(s.id)}>
										{s.label}
									</Chip>
								))}
							</div>
						</div>
						<div className="flex flex-col gap-1.5">
							<span className="text-muted-foreground text-xs">Text place</span>
							<div className="flex gap-1">
								{(["top", "middle", "bottom"] as const).map((p) => (
									<Chip key={p} active={place === p} onClick={() => setPlace(p)}>
										{p === "top" ? "Top" : p === "middle" ? "Middle" : "Bottom"}
									</Chip>
								))}
							</div>
						</div>
						<div className="flex flex-col gap-1.5">
							<span className="text-muted-foreground text-xs">Colour pop</span>
							<Slider value={[pop]} min={0} max={1} step={0.05} aria-label="Colour pop" onValueChange={([v]) => setPop(v)} />
							<span className="text-muted-foreground text-xs">Dark edges</span>
							<Slider value={[vignette]} min={0} max={1} step={0.05} aria-label="Dark edges" onValueChange={([v]) => setVignette(v)} />
							<span className="text-muted-foreground text-xs">Crop position</span>
							<Slider value={[focusX]} min={0} max={1} step={0.01} aria-label="Crop position" onValueChange={([v]) => setFocusX(v)} />
						</div>
					</div>
				</DialogBody>
				<DialogFooter>
					<Button variant="outline" disabled={!frame} onClick={() => save("image/png")}>
						Save PNG
					</Button>
					<Button disabled={!frame} onClick={() => save("image/jpeg")}>
						Save JPG
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
