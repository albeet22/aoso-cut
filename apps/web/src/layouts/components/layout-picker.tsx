// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { toast } from "sonner";
import { croppedSize } from "@/crop/crop";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { ImageElement, TimelineElement, VideoElement } from "@/timeline";
import {
	LAYOUT_MASK_ID_PREFIX,
	LAYOUT_PRESETS,
	type LayoutPreset,
	buildLayoutMask,
	placeInCell,
} from "@/layouts/layouts";

type VisualClip = { trackId: string; element: VideoElement | ImageElement; order: number };

/** Selected video/photo clips, background first (lowest track first). */
function selectedVisualClips(editor: EditorCore): VisualClip[] {
	const tracks = editor.scenes.getActiveScene().tracks;
	// Overlay tracks are listed top to bottom, then the main track.
	const ordered = [...tracks.overlay, tracks.main];
	const selected = new Set(editor.selection.getSelectedElements().map((ref) => ref.elementId));
	const clips: VisualClip[] = [];
	ordered.forEach((track, index) => {
		for (const element of track.elements as TimelineElement[]) {
			if (!selected.has(element.id)) continue;
			if (element.type !== "video" && element.type !== "image") continue;
			clips.push({ trackId: track.id, element, order: ordered.length - index });
		}
	});
	return clips.sort((a, b) => a.order - b.order);
}

function applyLayout(editor: EditorCore, preset: LayoutPreset) {
	const clips = selectedVisualClips(editor);
	if (clips.length < 2) {
		toast.info("Select 2 to 4 videos or photos on different tracks", {
			description: "Put them on top of each other on the timeline, then pick a layout.",
		});
		return;
	}
	const used = clips.slice(0, preset.clips);
	if (clips.length < preset.clips) {
		toast.info(`This layout needs ${preset.clips} clips; ${clips.length} selected`);
		return;
	}
	const canvas = editor.project.getActive().settings.canvasSize;
	const assets = editor.media.getAssets();
	const updates = used.map((clip, index) => {
		const asset = assets.find((item) => item.id === clip.element.mediaId);
		const source = croppedSize(
			{ width: asset?.width ?? canvas.width, height: asset?.height ?? canvas.height },
			clip.element.crop,
		);
		const place = placeInCell({ canvas, source, target: preset.cells[index] });
		const masks = (clip.element.masks ?? []).filter(
			(mask) => !mask.id.startsWith(LAYOUT_MASK_ID_PREFIX),
		);
		if (place.crop) masks.unshift(buildLayoutMask(place.crop));
		return {
			trackId: clip.trackId,
			elementId: clip.element.id,
			patch: {
				params: {
					...clip.element.params,
					"transform.positionX": Math.round(place.positionX),
					"transform.positionY": Math.round(place.positionY),
					"transform.scaleX": place.scale,
					"transform.scaleY": place.scale,
					"transform.rotate": 0,
				},
				masks,
			} as Partial<TimelineElement>,
		};
	});
	editor.timeline.updateElements({ updates });
	toast.success(`${preset.name} applied`);
}

/** Thumbnail of a layout: its cells drawn in a small canvas-shaped box. */
function LayoutIcon({ preset }: { preset: LayoutPreset }) {
	return (
		<svg viewBox="0 0 48 27" className="h-7 w-12">
			<rect x="0.5" y="0.5" width="47" height="26" rx="2" className="fill-muted stroke-border" />
			{preset.cells.map((cell, index) => (
				<rect
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed preset cells
					key={index}
					x={(cell.x - cell.w / 2) * 48 + 1}
					y={(cell.y - cell.h / 2) * 27 + 1}
					width={Math.max(1, cell.w * 48 - 2)}
					height={Math.max(1, cell.h * 27 - 2)}
					rx="1"
					className={cell.inset ? "fill-primary" : "fill-primary/50"}
				/>
			))}
		</svg>
	);
}

export function LayoutPicker() {
	const editor = useEditor();
	return (
		<div className="flex flex-col gap-2 border-b p-3">
			<span className="text-sm font-medium">Layout</span>
			<p className="text-muted-foreground text-xs">
				Arranges the selected clips (stacked on different tracks) on screen.
			</p>
			<div className="grid grid-cols-3 gap-1.5">
				{LAYOUT_PRESETS.map((preset) => (
					<button
						key={preset.id}
						type="button"
						title={preset.name}
						onClick={() => applyLayout(editor, preset)}
						className="hover:bg-accent flex flex-col items-center gap-1 rounded-md border p-1.5"
					>
						<LayoutIcon preset={preset} />
						<span className="text-[0.65rem] leading-tight">{preset.name}</span>
					</button>
				))}
			</div>
		</div>
	);
}
