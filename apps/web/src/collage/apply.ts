// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Builds a collage at the end of the timeline (one undo step). */
import { BatchCommand, InsertElementCommand } from "@/commands";
import type { Command } from "@/commands/base-command";
import type { EditorCore } from "@/core";
import { buildLayoutMask, placeInCell } from "@/layouts/layouts";
import type { Mask } from "@/masks/types";
import type { MediaAsset } from "@/media/types";
import type { ClipMotion } from "@/motion/definitions";
import type { CreateTimelineElement } from "@/timeline";
import { buildElementFromMedia, buildGraphicElement } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, type MediaTime } from "@/wasm";
import { type CellShape, type CollageLayout, squareCell, withGap } from "./layouts";

export type CollageAnimation = "none" | "pop" | "slide" | "fade";

export interface CollageRequest {
	media: MediaAsset[];
	layout: CollageLayout;
	gap: number;
	shape: CellShape;
	border: number;
	borderColor: string;
	background: string;
	animation: CollageAnimation;
	seconds: number;
}

function motionFor(animation: CollageAnimation, index: number): ClipMotion | undefined {
	if (animation === "none") return undefined;
	const type =
		animation === "pop" ? "in-pop" : animation === "fade" ? "in-fade" : index % 2 === 0 ? "in-slide-right" : "in-slide-left";
	return { in: { type, duration: 0.5 }, out: { type: "out-fade", duration: 0.4 } };
}

export function buildCollage(editor: EditorCore, request: CollageRequest): { seconds: number } {
	const cells = request.layout.cells;
	const media = request.media.slice(0, cells.length);
	if (media.length === 0) throw new Error("Choose photos or videos first");
	const canvas = editor.project.getActive().settings.canvasSize;
	const start = editor.timeline.getTotalDuration() as MediaTime;
	const stagger = request.animation === "none" ? 0 : 0.2;
	const seconds = Math.max(1, request.seconds);
	const commands: Command[] = [];

	// A full-frame colour behind the cells.
	const side = Math.min(canvas.width, canvas.height);
	const background = buildGraphicElement({
		definitionId: "rectangle",
		name: "Collage background",
		startTime: start,
		params: {
			fill: request.background,
			strokeWidth: 0,
			cornerRadius: 0,
			"transform.scaleX": canvas.width / side,
			"transform.scaleY": canvas.height / side,
		},
	});
	commands.push(
		new InsertElementCommand({
			element: { ...background, duration: mediaTimeFromSeconds({ seconds }) } as CreateTimelineElement,
			placement: { mode: "auto" },
		}),
	);

	media.forEach((asset, i) => {
		let cell = withGap(cells[i], request.gap, canvas);
		if (request.shape !== "rectangle") cell = squareCell(cell, canvas);
		const source = { width: asset.width || canvas.width, height: asset.height || canvas.height };
		const place = placeInCell({ canvas, source, target: cell });
		const delay = i * stagger;
		const length = Math.max(0.5, seconds - delay);
		const duration = asset.type === "video" ? Math.min(length, asset.duration ?? length) : length;
		const built = buildElementFromMedia({
			mediaId: asset.id,
			mediaType: asset.type === "video" ? "video" : "image",
			name: asset.name,
			duration: mediaTimeFromSeconds({ seconds: duration }),
			startTime: (start + mediaTimeFromSeconds({ seconds: delay })) as MediaTime,
		});
		const crop = place.crop ?? { width: 1, height: 1 };
		const base = buildLayoutMask(crop);
		const mask = {
			...base,
			type: request.shape,
			params: { ...base.params, strokeWidth: request.border, strokeColor: request.borderColor, strokeAlign: "inside" },
		} as Mask;
		const motion = motionFor(request.animation, i);
		commands.push(
			new InsertElementCommand({
				element: {
					...built,
					params: {
						...built.params,
						"transform.positionX": Math.round(place.positionX),
						"transform.positionY": Math.round(place.positionY),
						"transform.scaleX": place.scale,
						"transform.scaleY": place.scale,
					},
					masks: [mask],
					...(motion && { motion }),
				} as CreateTimelineElement,
				placement: { mode: "auto" },
			}),
		);
	});

	const batch = new BatchCommand(commands);
	batch.label = "Collage";
	editor.command.execute({ command: batch });
	editor.playback.seek({ time: start });
	return { seconds };
}
