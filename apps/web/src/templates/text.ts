// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** The words of a template at the size its frame takes, on its cards and on the timeline alike. */
import { fitFontSize } from "@/text/fit";
import { getTextMeasurementContext } from "@/text/measure-element";
import { presetStyleParams, TEXT_PRESETS } from "@/text/presets";
import type { TextElement } from "@/timeline";
import { DEFAULTS } from "@/timeline/defaults";
import type { Canvas, TemplateText, TemplateTextMask } from "./definitions";

export function templatePreset(id: string) {
	return TEXT_PRESETS.find((preset) => preset.id === id) ?? null;
}

/** A text's params, sized to the frame once its font is loaded (`fit`). */
export function templateTextParams(text: TemplateText, canvas: Canvas, fit = true): TextElement["params"] {
	const preset = templatePreset(text.preset);
	const params: TextElement["params"] = {
		...DEFAULTS.text.element.params,
		...(preset ? presetStyleParams(preset) : {}),
		content: text.content,
		"transform.positionY": Math.round(((text.y ?? 0.5) - 0.5) * canvas.height),
	};
	if (!fit) return params;
	return { ...params, fontSize: fitFontSize({ params, canvas, maxWidth: text.maxWidth, maxLines: text.maxLines }) };
}

/** Letter height for "video through letters", as a share of the frame's height: no word is wider than the frame. */
export function maskFontSize(mask: TemplateTextMask, canvas: Canvas): number {
	const ctx = getTextMeasurementContext();
	ctx.font = `${mask.fontWeight ?? "bold"} ${mask.size * canvas.height}px "${mask.fontFamily}", sans-serif`;
	const width = ctx.measureText(mask.content).width;
	return mask.size * Math.min(1, (canvas.width * 0.94) / Math.max(1, width));
}
