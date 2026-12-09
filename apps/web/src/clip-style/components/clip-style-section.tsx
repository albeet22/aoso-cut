// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEditor } from "@/editor/use-editor";
import type { ImageElement, VideoElement } from "@/timeline";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { cn } from "@/utils/ui";
import { CLIP_STYLE_PRESETS, type ClipStyle, DEFAULT_CLIP_STYLE, isStyled } from "@/clip-style/style";

/** Rounded corners, border and shadow for a video or picture. */
export function ClipStyleSection({ element, trackId }: { element: VideoElement | ImageElement; trackId: string }) {
	const editor = useEditor();
	const style: ClipStyle = { ...DEFAULT_CLIP_STYLE, ...element.clipStyle };

	const save = (next: ClipStyle, commit = true) => {
		const update = { clipStyle: isStyled(next) ? next : undefined };
		const preview = () =>
			editor.timeline.previewElements({ updates: [{ trackId, elementId: element.id, updates: update }] });
		if (!commit) {
			preview();
			return;
		}
		if (editor.timeline.isPreviewActive()) {
			preview();
			editor.timeline.commitPreview();
			return;
		}
		editor.timeline.updateElements({ updates: [{ trackId, elementId: element.id, patch: update }] });
	};
	const set = (changes: Partial<ClipStyle>, commit = true) => save({ ...style, ...changes }, commit);

	const slider = (label: string, key: "radius" | "border" | "shadowBlur" | "shadowDistance", max: number) => (
		<div className="flex flex-col gap-1.5">
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span>{Math.round(style[key])}</span>
			</div>
			<Slider
				value={[style[key]]}
				min={0}
				max={max}
				step={1}
				aria-label={label}
				onValueChange={([v]) => set({ [key]: v }, false)}
				onValueCommit={([v]) => set({ [key]: v }, true)}
			/>
		</div>
	);

	return (
		<Section collapsible sectionKey={`${element.id}:clip-style`}>
			<SectionHeader>
				<SectionTitle>Style</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					<div className="grid grid-cols-3 gap-1.5">
						{CLIP_STYLE_PRESETS.map((preset) => (
							<button
								key={preset.id}
								type="button"
								onClick={() => save({ ...DEFAULT_CLIP_STYLE, ...preset.style })}
								className={cn("border-border hover:bg-accent rounded-md border px-1 py-1 text-xs")}
							>
								{preset.name}
							</button>
						))}
					</div>
					{slider("Rounded corners", "radius", 100)}
					{slider("Border", "border", 20)}
					{style.border > 0 && (
						<label className="flex items-center justify-between text-xs">
							<span className="text-muted-foreground">Border color</span>
							<input
								type="color"
								value={style.borderColor}
								aria-label="Border color"
								onChange={(event) => set({ borderColor: event.target.value }, false)}
								onBlur={(event) => set({ borderColor: event.target.value })}
								className="h-6 w-10 cursor-pointer rounded border"
							/>
						</label>
					)}
					<div className="flex items-center justify-between">
						<span className="text-sm">Shadow</span>
						<Switch checked={style.shadow} onCheckedChange={(checked) => set({ shadow: checked })} />
					</div>
					{style.shadow && (
						<>
							{slider("Shadow softness", "shadowBlur", 100)}
							{slider("Shadow distance", "shadowDistance", 100)}
						</>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}
