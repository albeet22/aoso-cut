// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Album02Icon, LayoutGridIcon } from "@hugeicons/core-free-icons";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BeatVideoTile, SyncToSongButton } from "@/beat-sync/beat-video-card";
import { CollageMaker } from "@/collage/components/collage-maker";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { getLanguage } from "@/i18n/language";
import { LibraryToolbar, NothingFound, useCategory } from "@/library/components/library-toolbar";
import { LyricVideoTile } from "@/lyrics/lyric-video-card";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import { type OwnPictures, useOwnPictures } from "@/preview-art/frames";
import { makeMatcher } from "@/search/catalog";
import { usePanelQuery } from "@/search/panel-query";
import { SlideshowMaker } from "@/slideshow/components/slideshow-maker";
import { applyTemplate } from "@/templates/apply";
import { type Canvas, PROJECT_TEMPLATES, type ProjectTemplate, TEMPLATE_GROUPS, type TemplateOptions } from "@/templates/definitions";
import { MyTemplates } from "@/user-presets/components/my-templates";
import { cn } from "@/utils/ui";
import { MakerTile } from "./maker-tile";
import { TemplateCard, TemplatePlayer } from "./template-card";

const FRAMES: Array<{ id: string } & Canvas> = [
	{ id: "9:16", width: 1080, height: 1920 },
	{ id: "16:9", width: 1920, height: 1080 },
	{ id: "1:1", width: 1080, height: 1080 },
	{ id: "4:5", width: 1080, height: 1350 },
];
/** The person's own, saved from their projects. */
const MINE = { key: "mine", title: "My templates" };
const sameShape = (a: Canvas, b: Canvas) => Math.abs(a.width / a.height - b.width / b.height) < 0.01;

/** Ready-made videos: pick photos/videos and the template does the rest. */
export function TemplatesView() {
	const editor = useEditor();
	const assets = useEditor((e) => e.media.getAssets());
	const visual = assets.filter((a) => (a.type === "image" || a.type === "video") && !a.ephemeral);
	const own = useOwnPictures(8);
	const project = useEditor((e) => e.project.getActive().settings.canvasSize);

	// The project's own frame, until another one is picked here.
	const [frame, setFrame] = useState<string | null>(null);
	const [arabic, setArabic] = useState(() => getLanguage() === "ar");
	const canvas = FRAMES.find((f) => f.id === frame) ?? project;
	const options = useMemo<TemplateOptions>(
		() => ({ canvas: { width: canvas.width, height: canvas.height }, arabic }),
		[canvas.width, canvas.height, arabic],
	);

	const [maker, setMaker] = useState<"slideshow" | "collage" | null>(null);
	const [selected, setSelected] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	const pending = useRef<ProjectTemplate | null>(null);

	const [query, setQuery] = usePanelQuery();
	const searching = query.trim().length > 0;
	const [category, setCategory] = useCategory(searching);
	const groups = useMemo(() => {
		const matches = makeMatcher(query);
		return TEMPLATE_GROUPS.map((group) => ({
			...group,
			items: PROJECT_TEMPLATES.filter((t) => t.group === group.key && matches(t.name, t.hint, t.keywords, group.title)),
		})).filter((group) => group.items.length > 0);
	}, [query]);

	const run = async (template: ProjectTemplate, media: MediaAsset[]) => {
		if (media.length < template.min) {
			toast.info(`${template.name} needs at least ${template.min} photos or videos`);
			return;
		}
		setBusy(true);
		const toastId = toast.loading(`Building ${template.name}…`);
		try {
			const { seconds } = await applyTemplate({ editor, template, media: media.slice(0, template.max), options });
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
			setBusy(false);
		}
	};

	const onFiles = async (files: File[]) => {
		const template = pending.current;
		pending.current = null;
		if (!template || files.length === 0) return;
		setBusy(true);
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
			setBusy(false);
		}
	};

	const ratio = canvas.width / canvas.height;
	const columns = { gridTemplateColumns: `repeat(auto-fill, minmax(${ratio > 1.2 ? 140 : 92}px, 1fr))` };

	return (
		<PanelView title="Templates" contentClassName="flex flex-col gap-4 pb-4">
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
			{!searching && (
				<>
					<div className="grid grid-cols-4 gap-2">
						<BeatVideoTile />
						<LyricVideoTile />
						<MakerTile
							icon={Album02Icon}
							title="Slideshow"
							hint="Photos, music and a title"
							active={maker === "slideshow"}
							onClick={() => setMaker(maker === "slideshow" ? null : "slideshow")}
						/>
						<MakerTile
							icon={LayoutGridIcon}
							title="Collage"
							hint="Several pictures on one screen"
							active={maker === "collage"}
							onClick={() => setMaker(maker === "collage" ? null : "collage")}
						/>
					</div>
					{maker === "slideshow" && <SlideshowMaker onClose={() => setMaker(null)} />}
					{maker === "collage" && <CollageMaker onClose={() => setMaker(null)} />}
					<SyncToSongButton />
				</>
			)}

			<LibraryToolbar
				query={query}
				onQuery={setQuery}
				placeholder="Search templates"
				categories={[...TEMPLATE_GROUPS, MINE]}
				category={category}
				onCategory={setCategory}
			>
				<div className="@container">
					<div className="flex flex-wrap items-center gap-1.5" data-template-frame>
						{FRAMES.map((f) => (
							<FrameChip key={f.id} frame={f} active={sameShape(f, canvas)} onClick={() => setFrame(f.id)} />
						))}
						<div className="ms-auto flex" role="group" aria-label="Language of the words" data-no-translate>
							{[
								{ value: true, label: "عربي" },
								{ value: false, label: "English" },
							].map(({ value, label }) => (
								<button
									key={label}
									type="button"
									aria-pressed={arabic === value}
									onClick={() => setArabic(value)}
									className={cn(
										"h-7 px-2 text-xs transition-colors first:rounded-s-md last:rounded-e-md",
										arabic === value ? "bg-foreground text-background font-medium" : "bg-accent hover:bg-muted",
									)}
								>
									{label}
								</button>
							))}
						</div>
					</div>
				</div>
			</LibraryToolbar>

			{category === MINE.key && <MyTemplates />}
			{groups
				.filter((group) => category === null || group.key === category)
				.map((group) => (
					<div key={group.key} className="flex flex-col gap-1.5">
						<p className="text-muted-foreground text-xs">{group.title}</p>
						<div className="grid grid-flow-dense gap-x-2 gap-y-1.5" style={columns}>
							{group.items.map((template) => (
								<Fragment key={template.id}>
									<TemplateCard
										template={template}
										options={options}
										own={own}
										selected={selected === template.id}
										onPick={() => setSelected(selected === template.id ? null : template.id)}
									/>
									{selected === template.id && (
										<TemplateTray
											template={template}
											options={options}
											own={own}
											available={visual.length}
											busy={busy}
											onChoose={() => {
												pending.current = template;
												input.current?.click();
											}}
											onUseMine={() => void run(template, visual)}
										/>
									)}
								</Fragment>
							))}
						</div>
					</div>
				))}
			{groups.length === 0 && <NothingFound />}
		</PanelView>
	);
}

/** A frame's shape, drawn, and its name. */
function FrameChip({ frame, active, onClick }: { frame: { id: string } & Canvas; active: boolean; onClick: () => void }) {
	const scale = 13 / Math.max(frame.width, frame.height);
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors",
				active ? "bg-foreground text-background font-medium" : "bg-accent hover:bg-muted",
			)}
		>
			<span
				aria-hidden="true"
				className="rounded-[2px] border border-current @max-[21rem]:hidden"
				style={{ width: frame.width * scale, height: frame.height * scale }}
			/>
			<span dir="ltr">{frame.id}</span>
		</button>
	);
}

/** The chosen template, playing, and what to make it with. */
function TemplateTray({
	template,
	options,
	own,
	available,
	busy,
	onChoose,
	onUseMine,
}: {
	template: ProjectTemplate;
	options: TemplateOptions;
	own: OwnPictures | null;
	available: number;
	busy: boolean;
	onChoose: () => void;
	onUseMine: () => void;
}) {
	const tray = useRef<HTMLDivElement>(null);
	useEffect(() => {
		// In braces: newer browsers return a promise here, and an effect may only return a cleanup.
		void tray.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
	}, []);
	const tall = options.canvas.height > options.canvas.width;
	const enough = available >= template.min;
	return (
		<div
			ref={tray}
			className={cn("bg-accent/60 col-span-full flex scroll-mt-14 scroll-mb-3 gap-3 rounded-md p-3", !tall && "flex-col")}
			data-template-tray={template.id}
		>
			<TemplatePlayer
				template={template}
				options={options}
				own={own}
				className={tall ? "w-2/5 max-w-44 shrink-0 self-start" : options.canvas.width === options.canvas.height ? "mx-auto w-3/5" : "w-full"}
			/>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<span className="text-sm font-semibold">{template.name}</span>
				<span className="text-muted-foreground text-xs">{template.hint}</span>
				<span className="text-muted-foreground text-xs">
					{template.min === template.max ? `${template.min} photos or videos` : `${template.min} to ${template.max} photos or videos`}
				</span>
				<div className="mt-1 flex flex-col gap-2">
					{enough && (
						<Button className="h-10 w-full" disabled={busy} onClick={onUseMine}>
							{`Use my ${Math.min(available, template.max)} files`}
						</Button>
					)}
					<Button variant={enough ? "secondary" : "default"} className="h-10 w-full" disabled={busy} onClick={onChoose}>
						Choose photos/videos
					</Button>
				</div>
			</div>
		</div>
	);
}
