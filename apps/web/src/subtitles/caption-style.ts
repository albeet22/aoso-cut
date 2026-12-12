// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The caption style: font, text style, colour, size and animations chosen in
 * the Captions panel. It is applied to all captions at once and remembered,
 * so captions made later (imported or automatic) get it too.
 */
import { create } from "zustand";
import type { EditorCore } from "@/core";
import { loadFullFont } from "@/fonts/google-fonts";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import type { ClipMotion, MotionSlot } from "@/motion/definitions";
import type { LetterAnim } from "@/text/letters";
import { presetStyleParams, TEXT_PRESETS } from "@/text/presets";
import type { TextReveal } from "@/text/reveal";
import type { TextElement } from "@/timeline";

/** Captions are short: animations stay short so the words can be read. */
export const CAPTION_MOTION_SECONDS = 0.25;

export interface CaptionStyle {
	/** A text style from the Text panel (font, colours, outline, glow…). */
	presetId?: string;
	fontFamily?: string;
	fontSize?: number;
	color?: string;
	motionIn?: string | null;
	motionOut?: string | null;
	motionLoop?: string | null;
	/** Word-by-word reveal; replaced by a letter animation when one is set. */
	reveal?: TextReveal | null;
	letters?: LetterAnim | null;
}

const KEY = "aoso-caption-style";

function read(): CaptionStyle {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "{}") as CaptionStyle;
	} catch {
		return {};
	}
}

export const useCaptionStyle = create<{ style: CaptionStyle; set: (patch: Partial<CaptionStyle>) => void; reset: () => void }>()((set, get) => ({
	style: typeof window === "undefined" ? {} : read(),
	set: (patch) => {
		const style = { ...get().style, ...patch };
		try {
			localStorage.setItem(KEY, JSON.stringify(style));
		} catch {
			// Remembered for this session only.
		}
		set({ style });
	},
	reset: () => {
		try {
			localStorage.removeItem(KEY);
		} catch {
			// Nothing stored.
		}
		set({ style: {} });
	},
}));

export function hasCaptionStyle(style: CaptionStyle): boolean {
	return Object.values(style).some((value) => value !== undefined);
}

/** Text params for a style; content, size and position are left alone unless set. */
export function captionParams(style: CaptionStyle): Record<string, string | number | boolean> {
	const params: Record<string, string | number | boolean> = {};
	const preset = style.presetId ? TEXT_PRESETS.find((p) => p.id === style.presetId) : undefined;
	if (preset) {
		for (const [key, value] of Object.entries(presetStyleParams(preset))) {
			if (key === "content" || key === "fontSize" || key.startsWith("transform.")) continue;
			params[key] = value;
		}
	}
	if (style.fontFamily) params.fontFamily = style.fontFamily;
	if (style.color) params.color = style.color;
	if (style.fontSize) params.fontSize = style.fontSize;
	return params;
}

function slot(type: string | null | undefined, kind: "in" | "out" | "loop"): MotionSlot | undefined {
	if (!type) return undefined;
	return kind === "loop" ? { type, speed: 1 } : { type, duration: CAPTION_MOTION_SECONDS };
}

/** The style as a patch for one caption (only what the style sets). */
export function captionPatch(style: CaptionStyle, element: TextElement): Partial<TextElement> {
	const patch: Partial<TextElement> = {};
	const params = captionParams(style);
	if (Object.keys(params).length > 0) patch.params = { ...element.params, ...params } as TextElement["params"];
	if (style.motionIn !== undefined || style.motionOut !== undefined || style.motionLoop !== undefined) {
		const current = element.motion ?? {};
		const motion: ClipMotion = {
			in: style.motionIn === undefined ? current.in : slot(style.motionIn, "in"),
			out: style.motionOut === undefined ? current.out : slot(style.motionOut, "out"),
			loop: style.motionLoop === undefined ? current.loop : slot(style.motionLoop, "loop"),
		};
		patch.motion = motion.in || motion.out || motion.loop ? motion : undefined;
	}
	if (style.letters !== undefined) {
		patch.letterAnim = style.letters ?? undefined;
		if (style.letters) patch.textReveal = undefined;
	}
	if (style.reveal !== undefined && !style.letters) {
		patch.textReveal = style.reveal ?? undefined;
		if (style.reveal) patch.letterAnim = undefined;
	}
	return patch;
}

/** Fonts are fetched before use so the captions don't flash a fallback. */
export async function loadCaptionFonts(style: CaptionStyle): Promise<void> {
	const family = captionParams(style).fontFamily;
	if (typeof family === "string" && family && !SYSTEM_FONTS.has(family)) {
		await loadFullFont({ family }).catch(() => {});
	}
}

/** Applies a style to these captions in one step (one undo). */
export async function applyCaptionStyle(
	editor: EditorCore,
	targets: Array<{ trackId: string; element: TextElement }>,
	style: CaptionStyle,
): Promise<number> {
	if (targets.length === 0 || !hasCaptionStyle(style)) return 0;
	await loadCaptionFonts(style);
	editor.timeline.updateElements({
		updates: targets.map(({ trackId, element }) => ({ trackId, elementId: element.id, patch: captionPatch(style, element) })),
	});
	return targets.length;
}

/** The text clips on a track (for captions just added). */
export function captionsOnTrack(editor: EditorCore, trackId: string): Array<{ trackId: string; element: TextElement }> {
	const track = editor.timeline.getTrackById({ trackId });
	return (track?.elements ?? []).filter((e) => e.type === "text").map((element) => ({ trackId, element: element as TextElement }));
}

interface TextTarget {
	trackId: string;
	element: TextElement;
}

/** Selected text clips, or every caption clip when no text is selected. */
export function getCaptionTargets(editor: EditorCore): TextTarget[] {
	const tracks = editor.scenes.getActiveScene().tracks;
	const all: TextTarget[] = [];
	for (const track of tracks.overlay) {
		if (track.type !== "text") continue;
		for (const element of track.elements) all.push({ trackId: track.id, element: element as TextElement });
	}
	const selected = new Set(editor.selection.getSelectedElements().map((ref) => ref.elementId));
	const selectedText = all.filter((target) => selected.has(target.element.id));
	if (selectedText.length > 0) return selectedText;
	const captions = all.filter((target) => target.element.name.startsWith("Caption"));
	return captions.length > 0 ? captions : all;
}
