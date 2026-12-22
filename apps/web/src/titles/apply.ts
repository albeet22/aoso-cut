// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Puts a ready-made title on the timeline at the playhead (one undo step). */
import { BatchCommand, InsertElementCommand } from "@/commands";
import type { Command } from "@/commands/base-command";
import type { EditorCore } from "@/core";
import { loadFullFont } from "@/fonts/google-fonts";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import type { CreateTimelineElement } from "@/timeline";
import { DEFAULTS } from "@/timeline/defaults";
import { buildGraphicElement, buildTextElement } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, type MediaTime } from "@/wasm";
import { getTextMeasurementContext, measureTextElement } from "@/text/measure-element";
import type { TitleBoxLayer, TitleDefinition, TitleTextLayer } from "./definitions";
import { placeTitle } from "./place";

type Canvas = { width: number; height: number };
const DEFAULT_FONT = "Inter";

/** Text params for a layer (style, place). Exported for tests. */
export function textLayerParams(layer: TitleTextLayer, canvas: Canvas): Record<string, string | number | boolean> {
	return {
		...DEFAULTS.text.element.params,
		content: layer.content,
		fontSize: layer.size,
		fontFamily: layer.font ?? DEFAULT_FONT,
		color: layer.color,
		fontWeight: layer.bold ? "bold" : "normal",
		textAlign: "center",
		letterSpacing: layer.spacing ?? 0,
		"stroke.width": layer.outline?.width ?? 0,
		"stroke.color": layer.outline?.color ?? "#000000",
		"background.enabled": false,
		"shadow.enabled": !!(layer.glow || layer.shadow),
		"shadow.color": layer.glow ?? "#000000",
		"shadow.blur": layer.glow ? 40 : 18,
		"shadow.offsetX": 0,
		"shadow.offsetY": layer.glow ? 0 : 4,
		"transform.positionX": Math.round(layer.x * canvas.width),
		"transform.positionY": Math.round(layer.y * canvas.height),
	};
}

/**
 * Rectangle params: a square graphic at scale 1 is as big as the canvas's
 * short side, so width and height scale separately to make the bar.
 */
export function boxLayerParams(layer: TitleBoxLayer, canvas: Canvas): Record<string, string | number> {
	const side = Math.min(canvas.width, canvas.height);
	const scaleX = (layer.w * canvas.width) / side;
	const scaleY = (layer.h * canvas.height) / side;
	// The rectangle's corner radius is a percentage (50 = fully round) of half
	// its square before stretching; match the requested pixels on the short side.
	const pxPerUnit = (Math.min(scaleX, scaleY) * side) / 512;
	const radiusUnits = layer.radius ? layer.radius / Math.max(pxPerUnit, 0.0001) : 0;
	return {
		fill: layer.fill,
		strokeWidth: 0,
		cornerRadius: Math.min(50, Math.round((radiusUnits / 256) * 50 * 10) / 10),
		"transform.scaleX": scaleX,
		"transform.scaleY": scaleY,
		"transform.positionX": Math.round(layer.x * canvas.width),
		"transform.positionY": Math.round(layer.y * canvas.height),
	};
}

/** A text's width in the wide design, in pixels; its font has to be loaded. */
function designWidth(layer: TitleTextLayer): number {
	const params = { ...textLayerParams(layer, { width: 1920, height: 1080 }), wrap: false };
	return measureTextElement({
		element: { params, animations: undefined },
		canvasHeight: 1080,
		localTime: 0,
		ctx: getTextMeasurementContext(),
	}).block.maxWidth;
}

export async function insertTitle(editor: EditorCore, title: TitleDefinition): Promise<void> {
	const canvas = editor.project.getActive().settings.canvasSize;
	const fonts = new Set(
		title.layers.flatMap((layer) => (layer.kind === "text" && !SYSTEM_FONTS.has(layer.font ?? DEFAULT_FONT) ? [layer.font ?? DEFAULT_FONT] : [])),
	);
	await Promise.all([...fonts].map((family) => loadFullFont({ family }).catch(() => undefined)));

	const now = editor.playback.getCurrentTime();
	const at = (seconds: number) => (now + mediaTimeFromSeconds({ seconds })) as MediaTime;
	const commands: Command[] = [];
	// Boxes first so texts land on tracks above them.
	const layers = placeTitle({ layers: title.layers, canvas, widthOf: designWidth });
	const ordered = [...layers.filter((l) => l.kind === "box"), ...layers.filter((l) => l.kind === "text")];
	for (const layer of ordered) {
		const start = layer.start ?? 0;
		const seconds = Math.max(0.2, layer.seconds ?? title.seconds - start);
		const duration = mediaTimeFromSeconds({ seconds });
		let element: CreateTimelineElement;
		if (layer.kind === "text") {
			element = buildTextElement({
				raw: { ...DEFAULTS.text.element, name: layer.content, duration, params: textLayerParams(layer, canvas) },
				startTime: at(start),
			});
		} else {
			const built = buildGraphicElement({
				definitionId: "rectangle",
				name: "Title box",
				startTime: at(start),
				params: boxLayerParams(layer, canvas),
			});
			element = { ...built, duration };
		}
		commands.push(
			new InsertElementCommand({
				element: (layer.motion ? { ...element, motion: layer.motion } : element) as CreateTimelineElement,
				placement: { mode: "auto" },
			}),
		);
	}
	const batch = new BatchCommand(commands);
	batch.label = `Title: ${title.name}`;
	editor.command.execute({ command: batch });
}
