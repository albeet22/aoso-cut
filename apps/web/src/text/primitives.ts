import type { RevealFrame } from "@/text/reveal";
import { type LetterFrame, letterPose, letterUnits, paragraphDirections } from "@/text/letters";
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
import { wrapLines } from "./wrap";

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
	/** Index of each line's first letter in the text without its line breaks. */
	lineStarts: number[];
	/** Lines read from right to left: their full stops and question marks go on the left. */
	lineRtl: boolean[];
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
	maxWidth,
	ctx,
}: {
	text: TextLayoutParams;
	canvasHeight: number;
	/** Lines wider than this break at a space (px). */
	maxWidth?: number;
	ctx: TextCanvasContext;
}): MeasuredTextLayout {
	const resolvedLayout = resolveTextLayout({ text, canvasHeight });
	ctx.save();
	ctx.font = resolvedLayout.fontString;
	ctx.textBaseline = "middle";
	setCanvasLetterSpacing({
		ctx,
		letterSpacingPx: resolvedLayout.letterSpacing,
	});
	const { lines, starts, paragraphs } = wrapLines({ content: text.content, maxWidth, measure: (line) => ctx.measureText(line).width });
	const rtl = paragraphDirections(text.content);
	const lineMetrics = lines.map((line) => ctx.measureText(line));
	ctx.restore();

	const block = measureTextBlock({
		lineMetrics,
		lineHeightPx: resolvedLayout.lineHeightPx,
	});

	return {
		...resolvedLayout,
		lines,
		lineStarts: starts,
		lineRtl: paragraphs.map((paragraph) => rtl[paragraph]),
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
	gradient,
	glow,
	extrude,
	letters,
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
	/** Two-colour fill from textColor to `color`; angle in degrees (90 = left to right). */
	gradient?: { color: string; angle: number } | null;
	/** Neon glow around the letters, size in px. */
	glow?: { color: string; size: number } | null;
	/** Solid 3D depth below-right of the letters, in px. */
	extrude?: { depth: number; color: string } | null;
	/** Letter-by-letter animation for this frame. */
	letters?: LetterFrame | null;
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

	const mainFill = gradient ? buildTextGradient({ ctx, layout, from: textColor, gradient }) : textColor;
	ctx.fillStyle = mainFill;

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

	// Letters are numbered across all lines so they follow on from one another.
	const letterCounter = { value: 0 };
	const letterTotal = letters
		? layout.lines.reduce((n, line) => n + letterUnits(line, letters.anim.by === "word").filter((u) => !u.space).length, 0)
		: 0;
	for (let index = 0; index < layout.lines.length; index++) {
		const lineY = index * layout.lineHeightPx - layout.block.visualCenterOffset;
		const line = layout.lines[index];
		const lineFirstChar = layout.lineStarts[index];
		ctx.direction = layout.lineRtl[index] ? "rtl" : "ltr";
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
					fill: mainFill,
					outline: hasOutline ? outline : null,
					shadow: hasShadow ? shadow : null,
				});
			}
			continue;
		}

		if (letters && !reveal) {
			drawLetterLine({
				ctx,
				layout,
				lineIndex: index,
				lineY,
				frame: letters,
				counter: letterCounter,
				total: letterTotal,
				fill: mainFill,
				outline: hasOutline ? outline : null,
				shadow: hasShadow ? shadow : null,
				glow: glow && glow.size > 0.5 ? glow : null,
				extrude: extrude && extrude.depth > 0.5 ? extrude : null,
			});
			continue;
		}
		if (extrude && extrude.depth > 0.5) {
			drawExtrusion({ ctx, text: layout.lines[index], y: lineY, extrude, outline: hasOutline ? outline : null });
		}
		if (glow && glow.size > 0.5) {
			ctx.save();
			ctx.shadowColor = glow.color;
			ctx.shadowBlur = glow.size;
			ctx.fillStyle = glow.color;
			ctx.fillText(layout.lines[index], 0, lineY);
			ctx.shadowBlur = glow.size * 0.4;
			ctx.fillText(layout.lines[index], 0, lineY);
			ctx.restore();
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
			ctx.fillStyle = mainFill;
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
	fill: string | CanvasGradient;
	outline: { width: number; color: string } | null | undefined;
	shadow: { color: string; blur: number; offsetX: number; offsetY: number } | null | undefined;
}): void {
	const width = layout.lineMetrics[lineIndex].width;
	const left =
		layout.textAlign === "center" ? -width / 2 : layout.textAlign === "right" ? -width : 0;
	const rtl = layout.lineRtl[lineIndex];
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
		ctx.direction = layout.lineRtl[index] ? "rtl" : "ltr";
		ctx.strokeText(layout.lines[index], 0, lineY);
	}
}

/** Linear gradient across the whole text block. */
function buildTextGradient({
	ctx,
	layout,
	from,
	gradient,
}: {
	ctx: TextCanvasContext;
	layout: MeasuredTextLayout;
	from: string;
	gradient: { color: string; angle: number };
}): CanvasGradient {
	const width = layout.block.maxWidth;
	const height = Math.max(layout.block.height, layout.lineHeightPx);
	const cx = layout.textAlign === "left" ? width / 2 : layout.textAlign === "right" ? -width / 2 : 0;
	const cy = ((layout.lines.length - 1) * layout.lineHeightPx) / 2 - layout.block.visualCenterOffset;
	const angle = (gradient.angle * Math.PI) / 180;
	const dx = Math.sin(angle);
	const dy = -Math.cos(angle);
	const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2 || 1;
	const fill = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
	fill.addColorStop(0, from);
	fill.addColorStop(1, gradient.color);
	return fill;
}

/** Stacked copies of the line, stepping down-right, for a solid 3D look. */
/** Draws one line a letter (or a joined word) at a time, each in its own pose. */
function drawLetterLine({
	ctx,
	layout,
	lineIndex,
	lineY,
	frame,
	counter,
	total,
	fill,
	outline,
	shadow,
	glow,
	extrude,
}: {
	ctx: TextCanvasContext;
	layout: MeasuredTextLayout;
	lineIndex: number;
	lineY: number;
	frame: LetterFrame;
	counter: { value: number };
	total: number;
	fill: string | CanvasGradient;
	outline: { width: number; color: string } | null | undefined;
	shadow: { color: string; blur: number; offsetX: number; offsetY: number } | null | undefined;
	glow: { color: string; size: number } | null;
	extrude: { depth: number; color: string } | null;
}): void {
	const line = layout.lines[lineIndex];
	const width = layout.lineMetrics[lineIndex].width;
	const left = layout.textAlign === "left" ? 0 : layout.textAlign === "right" ? -width : -width / 2;
	const rtl = layout.lineRtl[lineIndex];
	const em = layout.scaledFontSize;
	for (const unit of letterUnits(line, frame.anim.by === "word")) {
		if (unit.space) continue;
		const before = ctx.measureText(line.slice(0, unit.start)).width;
		const own = ctx.measureText(unit.text).width;
		const x0 = rtl ? left + width - before - own : left + before;
		const pose = letterPose(frame, counter.value++, total);
		if (pose.alpha <= 0.001 || pose.scale <= 0.001) continue;
		ctx.save();
		ctx.translate(x0 + own / 2 + pose.dx * em, lineY + pose.dy * em);
		if (pose.rotate) ctx.rotate(pose.rotate);
		const sx = pose.sx ?? 1;
		if (pose.scale !== 1 || sx !== 1) ctx.scale(pose.scale * sx, pose.scale);
		ctx.globalAlpha *= pose.alpha;
		ctx.textAlign = "center";
		const blurPx = (pose.blur ?? 0) * em;
		if (blurPx > 0.3 && "filter" in ctx) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
		if (pose.glow && pose.glow > 0.02) {
			// A soft light around the letter, in the glow colour or the text colour.
			ctx.save();
			ctx.shadowColor = glow?.color ?? (typeof fill === "string" ? fill : "#ffffff");
			ctx.shadowBlur = em * 0.7 * pose.glow;
			ctx.globalAlpha *= Math.min(1, pose.glow);
			ctx.fillStyle = typeof fill === "string" ? fill : "#ffffff";
			ctx.fillText(unit.text, 0, 0);
			ctx.fillText(unit.text, 0, 0);
			ctx.restore();
		}
		if (extrude) drawExtrusion({ ctx, text: unit.text, y: 0, extrude, outline });
		if (glow) {
			ctx.save();
			ctx.shadowColor = glow.color;
			ctx.shadowBlur = glow.size;
			ctx.fillStyle = glow.color;
			ctx.fillText(unit.text, 0, 0);
			ctx.restore();
		}
		if (shadow) {
			ctx.save();
			ctx.shadowColor = shadow.color;
			ctx.shadowBlur = shadow.blur;
			ctx.shadowOffsetX = shadow.offsetX;
			ctx.shadowOffsetY = shadow.offsetY;
			if (outline) ctx.strokeText(unit.text, 0, 0);
			else ctx.fillText(unit.text, 0, 0);
			ctx.restore();
		} else if (outline) {
			ctx.strokeText(unit.text, 0, 0);
		}
		ctx.fillStyle = fill;
		ctx.fillText(unit.text, 0, 0);
		ctx.restore();
	}
}

function drawExtrusion({
	ctx,
	text,
	y,
	extrude,
	outline,
}: {
	ctx: TextCanvasContext;
	text: string;
	y: number;
	extrude: { depth: number; color: string };
	outline: { width: number; color: string } | null | undefined;
}): void {
	const steps = Math.min(40, Math.max(1, Math.round(extrude.depth)));
	const step = extrude.depth / steps;
	ctx.save();
	ctx.fillStyle = extrude.color;
	ctx.strokeStyle = extrude.color;
	for (let i = steps; i >= 1; i--) {
		const offset = i * step;
		if (outline) ctx.strokeText(text, offset * 0.7, y + offset);
		ctx.fillText(text, offset * 0.7, y + offset);
	}
	ctx.restore();
}
