import { isRtlText, type RevealFrame } from "@/text/reveal";
import type { TextCanvasContext, TextBlockMeasurement } from "@/text/layout";
import { DEFAULTS } from "@/timeline/defaults";
import { clamp } from "@/utils/math";
import { CORNER_RADIUS_MAX, CORNER_RADIUS_MIN } from "./background";
import {
	drawTextDecoration,
	getTextBackgroundRect,
	measureTextBlock,
	setCanvasLetterSpacing,
} from "./layout";
import { FONT_SIZE_SCALE_REFERENCE } from "./typography";

export type TextAlign = "left" | "center" | "right";
export type TextFontWeight = "normal" | "bold";
export type TextFontStyle = "normal" | "italic";
export type TextDecoration = "none" | "underline" | "line-through";

export interface TextLayoutParams {
	content: string;
	fontSize: number;
	fontFamily: string;
	fontWeight: TextFontWeight;
	fontStyle: TextFontStyle;
	textAlign: TextAlign;
	textDecoration?: TextDecoration;
	letterSpacing?: number;
	lineHeight?: number;
}

export interface ResolvedTextLayout {
	scaledFontSize: number;
	fontString: string;
	letterSpacing: number;
	lineHeightPx: number;
	fontSizeRatio: number;
	textAlign: TextAlign;
	textDecoration: TextDecoration;
}

export interface MeasuredTextLayout extends ResolvedTextLayout {
	lines: string[];
	lineMetrics: TextMetrics[];
	block: TextBlockMeasurement;
}

export interface ResolvedTextBackgroundLike {
	enabled: boolean;
	color: string;
	paddingX: number;
	paddingY: number;
	offsetX: number;
	offsetY: number;
	cornerRadius: number;
}

export function quoteFontFamily({ fontFamily }: { fontFamily: string }): string {
	return `"${fontFamily.replace(/"/g, '\\"')}"`;
}

export function buildTextFontString({
	fontFamily,
	fontWeight,
	fontStyle,
	scaledFontSize,
}: {
	fontFamily: string;
	fontWeight: TextFontWeight;
	fontStyle: TextFontStyle;
	scaledFontSize: number;
}): string {
	return `${fontStyle} ${fontWeight} ${scaledFontSize}px ${quoteFontFamily({ fontFamily })}, sans-serif`;
}

export function resolveTextLayout({
	text,
	canvasHeight,
}: {
	text: TextLayoutParams;
	canvasHeight: number;
}): ResolvedTextLayout {
	const scaledFontSize =
		text.fontSize * (canvasHeight / FONT_SIZE_SCALE_REFERENCE);
	const fontWeight = text.fontWeight === "bold" ? "bold" : "normal";
	const fontStyle = text.fontStyle === "italic" ? "italic" : "normal";
	const letterSpacing = text.letterSpacing ?? DEFAULTS.text.letterSpacing;
	const lineHeightPx =
		scaledFontSize * (text.lineHeight ?? DEFAULTS.text.lineHeight);
	const fontSizeRatio = text.fontSize / 15;

	return {
		scaledFontSize,
		fontString: buildTextFontString({
			fontFamily: text.fontFamily,
			fontWeight,
			fontStyle,
			scaledFontSize,
		}),
		letterSpacing,
		lineHeightPx,
		fontSizeRatio,
		textAlign: text.textAlign,
		textDecoration: text.textDecoration ?? "none",
	};
}

export function measureTextLayout({
	text,
	canvasHeight,
	ctx,
}: {
	text: TextLayoutParams;
	canvasHeight: number;
	ctx: TextCanvasContext;
}): MeasuredTextLayout {
	const resolvedLayout = resolveTextLayout({ text, canvasHeight });
	const lines = text.content.split("\n");

	ctx.save();
	ctx.font = resolvedLayout.fontString;
	ctx.textBaseline = "middle";
	setCanvasLetterSpacing({
		ctx,
		letterSpacingPx: resolvedLayout.letterSpacing,
	});
	const lineMetrics = lines.map((line) => ctx.measureText(line));
	ctx.restore();

	const block = measureTextBlock({
		lineMetrics,
		lineHeightPx: resolvedLayout.lineHeightPx,
	});

	return {
		...resolvedLayout,
		lines,
		lineMetrics,
		block,
	};
}

export function drawMeasuredTextLayout({
	ctx,
	layout,
	textColor,
	background,
	backgroundColor,
	textBaseline = "middle",
	outline,
	shadow,
	reveal,
}: {
	ctx: TextCanvasContext;
	layout: MeasuredTextLayout;
	textColor: string;
	background?: ResolvedTextBackgroundLike | null;
	backgroundColor?: string;
	textBaseline?: CanvasTextBaseline;
	/** Outline around the letters, width in px. */
	outline?: { width: number; color: string } | null;
	/** Drop shadow / glow behind the letters, sizes in px. */
	shadow?: { color: string; blur: number; offsetX: number; offsetY: number } | null;
	/** Animated captions: show or highlight only the first N characters. */
	reveal?: RevealFrame | null;
}): void {
	ctx.font = layout.fontString;
	ctx.textAlign = layout.textAlign;
	ctx.textBaseline = textBaseline;
	ctx.fillStyle = textColor;
	setCanvasLetterSpacing({ ctx, letterSpacingPx: layout.letterSpacing });

	if (
		background?.enabled &&
		backgroundColor &&
		backgroundColor !== "transparent" &&
		layout.lines.length > 0
	) {
		const backgroundRect = getTextBackgroundRect({
			textAlign: layout.textAlign,
			block: layout.block,
			background: {
				...background,
				color: backgroundColor,
			},
			fontSizeRatio: layout.fontSizeRatio,
		});
		if (backgroundRect) {
			const p =
				clamp({
					value: background.cornerRadius,
					min: CORNER_RADIUS_MIN,
					max: CORNER_RADIUS_MAX,
				}) / 100;
			const radius =
				(Math.min(backgroundRect.width, backgroundRect.height) / 2) * p;
			ctx.fillStyle = backgroundColor;
			ctx.beginPath();
			ctx.roundRect(
				backgroundRect.left,
				backgroundRect.top,
				backgroundRect.width,
				backgroundRect.height,
				radius,
			);
			ctx.fill();
			ctx.fillStyle = textColor;
		}
	}

	const hasOutline = Boolean(outline && outline.width > 0.01);
	const hasShadow = Boolean(
		shadow && (shadow.blur > 0.01 || Math.abs(shadow.offsetX) > 0.01 || Math.abs(shadow.offsetY) > 0.01),
	);
	if (hasOutline && outline) {
		ctx.strokeStyle = outline.color;
		ctx.lineWidth = outline.width * 2;
		ctx.lineJoin = "round";
		ctx.lineCap = "round";
		ctx.miterLimit = 2;
	}

	let lineStartChar = 0;
	for (let index = 0; index < layout.lines.length; index++) {
		const lineY = index * layout.lineHeightPx - layout.block.visualCenterOffset;
		const line = layout.lines[index];
		const lineFirstChar = lineStartChar;
		lineStartChar += line.length;
		const revealed = reveal
			? Math.max(0, Math.min(line.length, reveal.chars - lineFirstChar))
			: line.length;

		if (reveal?.mode === "hide" && revealed < line.length) {
			if (revealed > 0) {
				drawLinePart({
					ctx,
					layout,
					lineIndex: index,
					lineY,
					part: line.slice(0, revealed),
					fill: textColor,
					outline: hasOutline ? outline : null,
					shadow: hasShadow ? shadow : null,
				});
			}
			continue;
		}

		if (hasShadow && shadow) {
			// The shadow is cast once, by the outline when there is one.
			ctx.save();
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offsetX;
			ctx.shadowOffsetY = shadow.offsetY;
			if (hasOutline) ctx.strokeText(layout.lines[index], 0, lineY);
			else ctx.fillText(layout.lines[index], 0, lineY);
			ctx.restore();
		} else if (hasOutline) {
			ctx.strokeText(layout.lines[index], 0, lineY);
		}
		ctx.fillText(layout.lines[index], 0, lineY);
		if (reveal?.mode === "highlight" && revealed > 0) {
			drawLinePart({
				ctx,
				layout,
				lineIndex: index,
				lineY,
				part: line.slice(0, revealed),
				fill: reveal.color ?? textColor,
				outline: null,
				shadow: null,
			});
			ctx.fillStyle = textColor;
		}
		drawTextDecoration({
			ctx,
			textDecoration: layout.textDecoration,
			lineWidth: layout.lineMetrics[index].width,
			lineY,
			metrics: layout.lineMetrics[index],
			scaledFontSize: layout.scaledFontSize,
			textAlign: layout.textAlign,
		});
	}
}

/**
 * Draws the first part of a line exactly where it sits in the full line, so
 * revealing text doesn't make it jump. Right-to-left text grows from the right.
 */
function drawLinePart({
	ctx,
	layout,
	lineIndex,
	lineY,
	part,
	fill,
	outline,
	shadow,
}: {
	ctx: TextCanvasContext;
	layout: MeasuredTextLayout;
	lineIndex: number;
	lineY: number;
	part: string;
	fill: string;
	outline: { width: number; color: string } | null | undefined;
	shadow: { color: string; blur: number; offsetX: number; offsetY: number } | null | undefined;
}): void {
	const line = layout.lines[lineIndex];
	const width = layout.lineMetrics[lineIndex].width;
	const left =
		layout.textAlign === "center" ? -width / 2 : layout.textAlign === "right" ? -width : 0;
	const rtl = isRtlText(line);
	ctx.save();
	ctx.direction = rtl ? "rtl" : "ltr";
	ctx.textAlign = rtl ? "right" : "left";
	const x = rtl ? left + width : left;
	ctx.fillStyle = fill;
	if (shadow) {
		ctx.save();
		ctx.shadowColor = shadow.color;
		ctx.shadowBlur = shadow.blur;
		ctx.shadowOffsetX = shadow.offsetX;
		ctx.shadowOffsetY = shadow.offsetY;
		if (outline) ctx.strokeText(part, x, lineY);
		else ctx.fillText(part, x, lineY);
		ctx.restore();
	} else if (outline) {
		ctx.strokeText(part, x, lineY);
	}
	ctx.fillText(part, x, lineY);
	ctx.restore();
}

export function strokeMeasuredTextLayout({
	ctx,
	layout,
	strokeColor,
	strokeWidth,
	textBaseline = "middle",
}: {
	ctx: TextCanvasContext;
	layout: MeasuredTextLayout;
	strokeColor: string;
	strokeWidth: number;
	textBaseline?: CanvasTextBaseline;
}): void {
	ctx.font = layout.fontString;
	ctx.textAlign = layout.textAlign;
	ctx.textBaseline = textBaseline;
	ctx.strokeStyle = strokeColor;
	ctx.lineWidth = strokeWidth;
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	setCanvasLetterSpacing({ ctx, letterSpacingPx: layout.letterSpacing });

	for (let index = 0; index < layout.lines.length; index++) {
		const lineY = index * layout.lineHeightPx - layout.block.visualCenterOffset;
		ctx.strokeText(layout.lines[index], 0, lineY);
	}
}
