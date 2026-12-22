// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { toast } from "sonner";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TextElement, TimelineTrack } from "@/timeline";
import { cn } from "@/utils/ui";

/** #rrggbb or #rrggbbaa → its colour and alpha (0-1). */
export function splitAlpha(color: string): { rgb: string; alpha: number } {
	const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color.trim());
	if (!hex) return { rgb: color, alpha: 1 };
	return { rgb: `#${hex[1]}`, alpha: hex[2] ? Number.parseInt(hex[2], 16) / 255 : 1 };
}

/** A colour with this alpha, as #rrggbb (fully solid) or #rrggbbaa. */
export function withAlpha(color: string, alpha: number): string {
	const { rgb } = splitAlpha(color);
	if (!/^#[0-9a-f]{6}$/i.test(rgb)) return color;
	const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
	return a >= 255 ? rgb : `${rgb}${a.toString(16).padStart(2, "0")}`;
}

type Kind = "whole" | "letters";

/** The patch that gives a text this transparency (0 = solid, 1 = invisible). */
export function transparencyPatch(element: TextElement, kind: Kind, transparency: number): Partial<TextElement> {
	const params = element.params as Record<string, unknown>;
	if (kind === "whole") return { params: { ...element.params, opacity: Math.round((1 - transparency) * 100) / 100 } } as Partial<TextElement>;
	return { params: { ...element.params, color: withAlpha(String(params.color ?? "#ffffff"), 1 - transparency) } } as Partial<TextElement>;
}

function allTexts(editor: EditorCore): Array<{ track: TimelineTrack; element: TextElement }> {
	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	const out: Array<{ track: TimelineTrack; element: TextElement }> = [];
	for (const track of [scene.tracks.main, ...scene.tracks.overlay] as TimelineTrack[]) {
		for (const element of track.elements) if (element.type === "text") out.push({ track, element: element as TextElement });
	}
	return out;
}

/**
 * Text tab: how see-through the text is. "Whole text" fades the letters with
 * their outline, shadow and box; "Letters only" keeps the outline and makes
 * the letters themselves see-through (hollow letters when fully clear).
 */
export function TextTransparencySection({ element, trackId }: { element: TextElement; trackId: string }) {
	const editor = useEditor();
	const textCount = useEditor((e) => allTexts(e).length);
	const params = element.params as Record<string, unknown>;
	const whole = 1 - Number(params.opacity ?? 1);
	const letters = 1 - splitAlpha(String(params.color ?? "#ffffff")).alpha;

	const set = (kind: Kind, value: number, commit: boolean) => {
		const updates = transparencyPatch(element, kind, value);
		const preview = () => editor.timeline.previewElements({ updates: [{ trackId, elementId: element.id, updates }] });
		if (!commit) return preview();
		if (editor.timeline.isPreviewActive()) {
			preview();
			editor.timeline.commitPreview();
			return;
		}
		editor.timeline.updateElements({ updates: [{ trackId, elementId: element.id, patch: updates }] });
	};

	/** Every text in the project gets this text's transparency (one undo step). */
	const applyToAll = () => {
		const texts = allTexts(editor);
		editor.timeline.updateElements({
			updates: texts.map(({ track, element: other }) => {
				const otherParams = other.params as Record<string, unknown>;
				return {
					trackId: track.id,
					elementId: other.id,
					patch: {
						params: {
							...other.params,
							opacity: 1 - whole,
							color: withAlpha(String(otherParams.color ?? "#ffffff"), 1 - letters),
						},
					} as Partial<TextElement>,
				};
			}),
		});
		toast.success(texts.length === 1 ? "Applied to 1 text" : `Applied to ${texts.length} texts`);
	};

	const row = (kind: Kind, label: string, value: number) => (
		<div className="flex flex-col gap-2.5" data-transparency={kind}>
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span className="tabular-nums" dir="ltr">{`${Math.round(value * 100)}%`}</span>
			</div>
			<Slider
				value={[Math.round(value * 100)]}
				min={0}
				max={100}
				step={1}
				aria-label={label}
				onValueChange={([v]) => set(kind, v / 100, false)}
				onValueCommit={([v]) => set(kind, v / 100, true)}
			/>
			<div className="flex gap-1.5">
				{(kind === "letters" ? [0, 50, 75, 100] : [0, 25, 50, 75]).map((step) => (
					<button
						key={step}
						type="button"
						onClick={() => set(kind, step / 100, true)}
						className={cn(
							"flex-1 rounded-md border border-transparent px-2.5 py-1.5 text-xs tabular-nums",
							Math.round(value * 100) === step ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
						)}
					>
						<span dir="ltr">{`${step}%`}</span>
					</button>
				))}
			</div>
		</div>
	);

	return (
		<Section collapsible sectionKey={`${element.id}:transparency`}>
			<SectionHeader>
				<SectionTitle>Transparency</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-4" data-text-transparency>
					{row("whole", "Whole text", whole)}
					{row("letters", "Letters only (outline stays)", letters)}
					{textCount > 1 && (
						<Button variant="outline" size="sm" onClick={applyToAll} data-apply-all="text-transparency">
							{`Apply to all texts (${textCount})`}
						</Button>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}
