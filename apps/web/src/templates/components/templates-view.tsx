// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import { applyTemplate } from "@/templates/apply";
import { PROJECT_TEMPLATES, type ProjectTemplate } from "@/templates/definitions";
import { useGlobalSearch } from "@/search/search-store";
import { makeMatcher } from "@/search/catalog";
import { SearchFilterBanner } from "@/search/search-everything";
import { SlideshowMaker } from "@/slideshow/components/slideshow-maker";
import { CollageMaker } from "@/collage/components/collage-maker";
import { MyTemplates } from "@/user-presets/components/my-templates";
import { BeatVideoCard } from "@/beat-sync/beat-video-card";
import { LyricVideoCard } from "@/lyrics/lyric-video-card";

/** Ready-made videos: pick photos/videos and the template does the rest. */
export function TemplatesView() {
	const editor = useEditor();
	const assets = useEditor((e) => e.media.getAssets());
	const visual = assets.filter((a) => a.type === "image" || a.type === "video");
	const input = useRef<HTMLInputElement>(null);
	const pending = useRef<ProjectTemplate | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const query = useGlobalSearch((q) => q.query);
	const searching = query.trim().length > 0;
	const matches = makeMatcher(query);
	const templates = PROJECT_TEMPLATES.filter((t) => matches(t.name, t.hint, t.keywords));

	const run = async (template: ProjectTemplate, media: MediaAsset[]) => {
		if (media.length < template.min) {
			toast.info(`${template.name} needs at least ${template.min} photos or videos`);
			return;
		}
		setBusy(template.id);
		const toastId = toast.loading(`Building ${template.name}…`);
		try {
			const { seconds } = await applyTemplate({ editor, template, media: media.slice(0, template.max) });
			toast.success(`${template.name} ready (${Math.round(seconds)}s)`, {
				id: toastId,
				description: "Double-click any text on the timeline to change it.",
			});
		} catch (error) {
			toast.error("Couldn't build the template", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setBusy(null);
		}
	};

	const pickFiles = (template: ProjectTemplate) => {
		pending.current = template;
		input.current?.click();
	};

	const onFiles = async (files: File[]) => {
		const template = pending.current;
		pending.current = null;
		if (!template || files.length === 0) return;
		setBusy(template.id);
		try {
			const processed = await processMediaAssets({ files });
			const added: MediaAsset[] = [];
			for (const asset of processed) {
				const saved = await editor.media.addMediaAsset({
					projectId: editor.project.getActive().metadata.id,
					asset,
				});
				if (saved) added.push(saved);
			}
			await run(template, added);
		} finally {
			setBusy(null);
		}
	};

	return (
		<PanelView title="Templates" contentClassName="flex flex-col gap-3 pb-4">
			<input
				ref={input}
				type="file"
				accept="image/*,video/*"
				multiple
				className="hidden"
				onChange={(event) => {
					const files = Array.from(event.target.files ?? []);
					event.target.value = "";
					void onFiles(files);
				}}
			/>
			{searching ? (
				<SearchFilterBanner count={templates.length} />
			) : (
				<>
					<BeatVideoCard />
					<LyricVideoCard />
					<SlideshowMaker />
					<CollageMaker />
					<MyTemplates />
				</>
			)}
			<p className="text-muted-foreground text-xs">
				Pick photos or videos and a ready-made video is built on the timeline. Everything stays editable.
			</p>
			{templates.map((template) => (
				<div key={template.id} className="flex flex-col gap-2 rounded-lg border p-3" data-template-id={template.id} data-search-target={`template:${template.id}`}>
					<div className="flex items-baseline justify-between gap-2">
						<span className="text-sm font-medium">{template.name}</span>
						<span className="text-muted-foreground text-xs" dir="ltr">
							{template.min === template.max ? `${template.min}` : `${template.min}–${template.max}`}
						</span>
					</div>
					<span className="text-muted-foreground text-xs">{template.hint}</span>
					<div className="flex gap-2">
						<Button size="sm" disabled={busy !== null} onClick={() => pickFiles(template)}>
							Choose photos/videos
						</Button>
						{visual.length >= template.min && (
							<Button
								size="sm"
								variant="outline"
								disabled={busy !== null}
								onClick={() => void run(template, visual)}
							>
								{`Use my ${Math.min(visual.length, template.max)} files`}
							</Button>
						)}
					</div>
				</div>
			))}
		</PanelView>
	);
}
