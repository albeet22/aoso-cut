// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { type ClipCrop, type CropHandle, cropToRatio, dragCrop, isCropped, NO_CROP } from "@/crop/crop";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import { getSourceTimeAtClipTime } from "@/retime";
import { loadImageSource } from "@/services/renderer/nodes/image-node";
import { videoCache } from "@/services/video-cache/service";
import type { ImageElement, TimelineElement, VideoElement } from "@/timeline";
import { cn } from "@/utils/ui";
import { TICKS_PER_SECOND } from "@/wasm";

type Target = { trackId: string; element: VideoElement | ImageElement };

const useCropDialog = create<{ target: Target | null }>()(() => ({ target: null }));

/** Opens the crop window for a video or picture. */
export function openCrop(target: Target): void {
	useCropDialog.setState({ target });
}

const RATIOS: Array<{ label: string; ratio: number | "free" | "whole" }> = [
	{ label: "Free", ratio: "free" },
	{ label: "Original", ratio: "whole" },
	{ label: "9:16", ratio: 9 / 16 },
	{ label: "16:9", ratio: 16 / 9 },
	{ label: "1:1", ratio: 1 },
	{ label: "4:5", ratio: 4 / 5 },
	{ label: "3:4", ratio: 3 / 4 },
	{ label: "4:3", ratio: 4 / 3 },
	{ label: "2.39:1", ratio: 2.39 },
];

const HANDLES: CropHandle[] = ([-1, 0, 1] as const).flatMap((y) =>
	([-1, 0, 1] as const).flatMap((x) => (x === 0 && y === 0 ? [] : [{ x, y }])),
);
const CURSORS: Record<string, string> = { "-1,-1": "nwse-resize", "1,1": "nwse-resize", "1,-1": "nesw-resize", "-1,1": "nesw-resize", "0,-1": "ns-resize", "0,1": "ns-resize", "-1,0": "ew-resize", "1,0": "ew-resize" };

type Picture = { source: CanvasImageSource; width: number; height: number };

/** The clip's picture at the playhead, or its first one. */
async function pictureOf(editor: EditorCore, element: VideoElement | ImageElement): Promise<Picture | null> {
	const asset = editor.media.getAssets().find((candidate) => candidate.id === element.mediaId);
	if (!asset?.url) return null;
	if (element.type === "image") return loadImageSource({ url: asset.url, maxSourceSize: 2048 });
	const clipTime = Math.min(Math.max(0, editor.playback.getCurrentTime() - element.startTime), Math.max(0, element.duration - 1));
	const frame = await videoCache.getFrameAt({
		mediaId: asset.id,
		file: asset.file,
		time: (element.trimStart + getSourceTimeAtClipTime({ clipTime, retime: element.retime })) / TICKS_PER_SECOND,
		streamKey: "crop",
		maxSize: 1280,
	});
	return frame ? { source: frame.canvas, width: frame.canvas.width, height: frame.canvas.height } : null;
}

/** Where a crop starts from: the shape it already has, if it is one of those offered. */
function ratioOf(crop: ClipCrop, size: { width: number; height: number }): number | null {
	if (!isCropped(crop)) return null;
	const now = ((1 - crop.left - crop.right) * size.width) / ((1 - crop.top - crop.bottom) * size.height);
	const known = RATIOS.find(({ ratio }) => typeof ratio === "number" && Math.abs(ratio - now) < 0.01);
	return typeof known?.ratio === "number" ? known.ratio : null;
}

export function CropDialog() {
	const target = useCropDialog((state) => state.target);
	const close = () => useCropDialog.setState({ target: null });
	return (
		<Dialog open={target !== null} onOpenChange={(open) => !open && close()}>
			<DialogContent className="max-w-3xl gap-4 pb-6" data-crop>
				<DialogHeader>
					<DialogTitle>Crop</DialogTitle>
					<DialogDescription className="sr-only">Drag the edges, or pick a shape.</DialogDescription>
				</DialogHeader>
				{target && <Cropper key={target.element.id} {...target} onClose={close} />}
			</DialogContent>
		</Dialog>
	);
}

function Cropper({ element, trackId, onClose }: Target & { onClose: () => void }) {
	const editor = useEditor();
	const [picture, setPicture] = useState<Picture | null>(null);
	const [hasFailed, setHasFailed] = useState(false);
	const [crop, setCrop] = useState<ClipCrop>(element.crop ?? NO_CROP);
	const [ratio, setRatio] = useState<number | null>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const boxRef = useRef<HTMLDivElement>(null);
	const drag = useRef<{ handle: CropHandle; x: number; y: number; crop: ClipCrop } | null>(null);

	useEffect(() => {
		let isGone = false;
		pictureOf(editor, element)
			.then((found) => {
				if (isGone) return;
				setPicture(found);
				setHasFailed(found === null);
				if (found) setRatio(ratioOf(element.crop ?? NO_CROP, found));
			})
			.catch(() => !isGone && setHasFailed(true));
		return () => {
			isGone = true;
		};
	}, [editor, element]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !picture) return;
		canvas.width = picture.width;
		canvas.height = picture.height;
		canvas.getContext("2d")?.drawImage(picture.source, 0, 0, picture.width, picture.height);
	}, [picture]);

	const start = (handle: CropHandle) => (event: PointerEvent) => {
		event.preventDefault();
		event.stopPropagation();
		event.currentTarget.setPointerCapture(event.pointerId);
		drag.current = { handle, x: event.clientX, y: event.clientY, crop };
	};
	const pull = (event: PointerEvent) => {
		const shown = boxRef.current?.getBoundingClientRect();
		if (!drag.current || !shown || !picture) return;
		setCrop(
			dragCrop({
				crop: drag.current.crop,
				handle: drag.current.handle,
				dx: (event.clientX - drag.current.x) / shown.width,
				dy: (event.clientY - drag.current.y) / shown.height,
				ratio,
				size: picture,
			}),
		);
	};
	const letGo = () => {
		drag.current = null;
	};
	const moves = { onPointerMove: pull, onPointerUp: letGo, onPointerCancel: letGo };

	const pick = (choice: (typeof RATIOS)[number]["ratio"]) => {
		if (!picture) return;
		if (choice === "free") {
			setRatio(null);
			return;
		}
		if (choice === "whole") {
			setRatio(null);
			setCrop(NO_CROP);
			return;
		}
		setRatio(choice);
		setCrop(cropToRatio(crop, choice, picture));
	};

	const save = () => {
		const next = isCropped(crop) ? crop : undefined;
		if (JSON.stringify(next) !== JSON.stringify(element.crop)) {
			editor.timeline.updateElements({
				updates: [{ trackId, elementId: element.id, patch: { crop: next } as Partial<TimelineElement> }],
			});
		}
		onClose();
	};

	const percent = (value: number) => `${value * 100}%`;
	const box = { left: percent(crop.left), top: percent(crop.top), right: percent(crop.right), bottom: percent(crop.bottom) };
	const isChosen = (choice: (typeof RATIOS)[number]["ratio"]) =>
		choice === "whole" ? !isCropped(crop) && ratio === null : choice === "free" ? isCropped(crop) && ratio === null : ratio === choice;

	return (
		<>
			<div className="flex h-[min(52vh,30rem)] items-center justify-center px-6 sideways:h-[46vh]" dir="ltr">
				{picture ? (
					<div
						ref={boxRef}
						className="relative max-h-full max-w-full touch-none select-none"
						style={{ aspectRatio: picture.width / picture.height, ...(picture.width >= picture.height ? { width: "100%" } : { height: "100%" }), maxWidth: `min(100%, calc(min(52vh, 30rem) * ${picture.width / picture.height}))` }}
					>
						<canvas ref={canvasRef} className="size-full" />
						<span className="pointer-events-none absolute inset-0 overflow-hidden">
							<span className="absolute shadow-[0_0_0_9999px_rgb(0_0_0/0.65)]" style={box} />
						</span>
						<div
							data-crop-box
							className="absolute cursor-move outline outline-1 outline-white"
							style={box}
							onPointerDown={start({ x: 0, y: 0 })}
							{...moves}
						>
							{[1 / 3, 2 / 3].map((third) => (
								<span key={third} className="pointer-events-none contents">
									<span className="pointer-events-none absolute inset-y-0 w-px bg-white/35" style={{ left: percent(third) }} />
									<span className="pointer-events-none absolute inset-x-0 h-px bg-white/35" style={{ top: percent(third) }} />
								</span>
							))}
							{HANDLES.map((handle) => (
								<button
									key={`${handle.x},${handle.y}`}
									type="button"
									aria-label="Resize"
									data-handle={`${handle.x},${handle.y}`}
									className="absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
									style={{ left: percent((handle.x + 1) / 2), top: percent((handle.y + 1) / 2), cursor: CURSORS[`${handle.x},${handle.y}`] }}
									onPointerDown={start(handle)}
									{...moves}
								>
									<span
										className={cn(
											"rounded-xs bg-white shadow",
											handle.x !== 0 && handle.y !== 0 ? "size-3" : handle.x === 0 ? "h-1.5 w-6" : "h-6 w-1.5",
										)}
									/>
								</button>
							))}
						</div>
					</div>
				) : (
					<p className="text-muted-foreground text-sm">{hasFailed ? "This clip's file can't be opened." : "Loading"}</p>
				)}
			</div>
			<div className="scrollbar-hidden flex gap-1.5 overflow-x-auto px-6" dir="ltr">
				{RATIOS.map((choice) => (
					<button
						key={choice.label}
						type="button"
						aria-pressed={isChosen(choice.ratio)}
						disabled={!picture}
						onClick={() => pick(choice.ratio)}
						className={cn(
							"shrink-0 rounded-md px-3 py-1.5 text-xs",
							isChosen(choice.ratio) ? "bg-foreground text-background" : "bg-accent hover:bg-muted",
						)}
					>
						{choice.label}
					</button>
				))}
			</div>
			<div className="flex justify-end gap-2 px-6">
				<Button variant="outline" onClick={onClose}>
					Cancel
				</Button>
				<Button disabled={!picture} onClick={save}>
					Apply
				</Button>
			</div>
		</>
	);
}
