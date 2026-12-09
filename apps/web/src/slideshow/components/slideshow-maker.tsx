// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import { MUSIC_MOODS, type MusicMood } from "@/music/generator";
import { cn } from "@/utils/ui";
import { buildSlideshow } from "@/slideshow/apply";
import { SLIDE_TRANSITIONS, slideSeconds, type SlideMotion } from "@/slideshow/plan";

const SHAPES = [
	{ id: "16:9", width: 1920, height: 1080 },
	{ id: "9:16", width: 1080, height: 1920 },
	{ id: "1:1", width: 1080, height: 1080 },
	{ id: "4:5", width: 1080, height: 1350 },
] as const;

const MOTIONS: Array<{ id: SlideMotion; label: string }> = [
	{ id: "kenburns", label: "Pan & zoom" },
	{ id: "zoom", label: "Zoom only" },
	{ id: "none", label: "Still" },
];

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"rounded-md border px-2 py-1 text-xs",
				active ? "border-primary bg-primary/15 text-primary" : "border-border hover:bg-accent",
			)}
		>
			{children}
		</button>
	);
}

function formatSeconds(total: number): string {
	const s = Math.round(total);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Photos → a finished slideshow: camera moves, transitions, music on the beat, titles. */
export function SlideshowMaker() {
	const editor = useEditor();
	const assets = useEditor((e) => e.media.getAssets());
	const canvasSize = useEditor((e) => e.project.getActive().settings.canvasSize);
	const images = useMemo(() => assets.filter((a) => a.type === "image" && !a.ephemeral), [assets]);
	const [open, setOpen] = useState(false);
	const [picked, setPicked] = useState<string[]>([]);
	const [shape, setShape] = useState<string>(
		() => SHAPES.find((s) => s.width * canvasSize.height === s.height * canvasSize.width)?.id ?? "16:9",
	);
	const [seconds, setSeconds] = useState(3);
	const [motion, setMotion] = useState<SlideMotion>("kenburns");
	const [transition, setTransition] = useState<string>("mixed");
	const [mood, setMood] = useState<MusicMood | null>("calm");
	const [title, setTitle] = useState("");
	const [ending, setEnding] = useState("");
	const [busy, setBusy] = useState(false);
	const input = useRef<HTMLInputElement>(null);

	const chosen = picked.map((id) => images.find((a) => a.id === id)).filter((a): a is MediaAsset => !!a);
	const bpm = mood ? (MUSIC_MOODS.find((m) => m.id === mood)?.bpm ?? null) : null;
	const each = slideSeconds({ seconds, bpm });

	const toggle = (id: string) =>
		setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

	const addFiles = async (files: File[]) => {
		if (files.length === 0) return;
		setBusy(true);
		try {
			const processed = await processMediaAssets({ files });
			const ids: string[] = [];
			for (const asset of processed) {
				const saved = await editor.media.addMediaAsset({ projectId: editor.project.getActive().metadata.id, asset });
				if (saved && saved.type === "image") ids.push(saved.id);
			}
			setPicked((list) => [...list, ...ids.filter((id) => !list.includes(id))]);
		} finally {
			setBusy(false);
		}
	};

	const build = async () => {
		const size = SHAPES.find((s) => s.id === shape) ?? SHAPES[0];
		setBusy(true);
		const toastId = toast.loading("Building the slideshow…");
		try {
			const result = await buildSlideshow(editor, {
				photos: chosen,
				canvas: { width: size.width, height: size.height },
				seconds,
				motion,
				transition,
				mood,
				title,
				ending,
			});
			toast.success(`Slideshow ready (${formatSeconds(result.seconds)})`, {
				id: toastId,
				description: "Every photo, move and text stays editable on the timeline.",
			});
			setOpen(false);
			setPicked([]);
		} catch (error) {
			toast.error("Couldn't build the slideshow", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setBusy(false);
		}
	};

	if (!open) {
		return (
			<div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
				<span className="text-sm font-medium">Slideshow maker</span>
				<span className="text-muted-foreground text-xs">
					Turn photos into a video with camera moves, transitions, music on the beat and a title.
				</span>
				<Button size="sm" onClick={() => setOpen(true)}>
					Make a slideshow
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-3 rounded-lg border border-primary/40 p-3" data-slideshow-maker>
			<input
				ref={input}
				type="file"
				accept="image/*"
				multiple
				className="hidden"
				onChange={(event) => {
					const files = Array.from(event.target.files ?? []);
					event.target.value = "";
					void addFiles(files);
				}}
			/>
			<div className="flex items-center justify-between">
				<span className="text-sm font-medium">Slideshow maker</span>
				<Button size="sm" variant="text" onClick={() => setOpen(false)}>
					Close
				</Button>
			</div>

			<div className="flex items-center justify-between gap-2">
				<span className="text-muted-foreground text-xs">{`Photos in order (${chosen.length})`}</span>
				<div className="flex gap-1">
					{images.length > 0 && (
						<Button
							size="sm"
							variant="outline"
							onClick={() => setPicked(picked.length === images.length ? [] : images.map((a) => a.id))}
						>
							{picked.length === images.length ? "Clear" : "Select all"}
						</Button>
					)}
					<Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
						Add photos
					</Button>
				</div>
			</div>
			{images.length === 0 ? (
				<p className="text-muted-foreground rounded-md border border-dashed p-3 text-center text-xs">
					No photos in this project yet. Add some to start.
				</p>
			) : (
				<div className="grid grid-cols-4 gap-1.5">
					{images.map((asset) => {
						const order = picked.indexOf(asset.id);
						return (
							<button
								key={asset.id}
								type="button"
								title={asset.name}
								onClick={() => toggle(asset.id)}
								className={cn(
									"relative aspect-square overflow-hidden rounded-md border-2",
									order >= 0 ? "border-primary" : "border-transparent opacity-70 hover:opacity-100",
								)}
							>
								{asset.url && <img src={asset.url} alt={asset.name} className="size-full object-cover" />}
								{order >= 0 && (
									<span className="bg-primary text-primary-foreground absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full text-[10px]">
										{order + 1}
									</span>
								)}
							</button>
						);
					})}
				</div>
			)}

			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Shape</span>
				<div className="flex flex-wrap gap-1">
					{SHAPES.map((s) => (
						<Chip key={s.id} active={shape === s.id} onClick={() => setShape(s.id)}>
							<span dir="ltr">{s.id}</span>
						</Chip>
					))}
				</div>
			</div>

			<div className="flex flex-col gap-1.5">
				<div className="flex justify-between text-xs">
					<span className="text-muted-foreground">Each photo</span>
					<span dir="ltr" className="tabular-nums">{`${each.toFixed(1)}s`}</span>
				</div>
				<Slider value={[seconds]} min={1} max={8} step={0.5} aria-label="Seconds per photo" onValueChange={([v]) => setSeconds(v)} />
			</div>

			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Camera</span>
				<div className="flex flex-wrap gap-1">
					{MOTIONS.map((m) => (
						<Chip key={m.id} active={motion === m.id} onClick={() => setMotion(m.id)}>
							{m.label}
						</Chip>
					))}
				</div>
			</div>

			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Transition</span>
				<div className="flex flex-wrap gap-1">
					{SLIDE_TRANSITIONS.map((t) => (
						<Chip key={t.id} active={transition === t.id} onClick={() => setTransition(t.id)}>
							{t.label}
						</Chip>
					))}
				</div>
			</div>

			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Music</span>
				<div className="flex flex-wrap gap-1">
					<Chip active={mood === null} onClick={() => setMood(null)}>
						No music
					</Chip>
					{MUSIC_MOODS.map((m) => (
						<Chip key={m.id} active={mood === m.id} onClick={() => setMood(m.id)}>
							{m.name}
						</Chip>
					))}
				</div>
				{mood && <span className="text-muted-foreground text-xs">Photos change on the beat.</span>}
			</div>

			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Title (optional)</span>
				<Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Our summer" />
				<span className="text-muted-foreground text-xs">Ending (optional)</span>
				<Input value={ending} onChange={(e) => setEnding(e.target.value)} placeholder="The end" />
			</div>

			<Button disabled={busy || chosen.length === 0} onClick={() => void build()}>
				{chosen.length === 0
					? "Pick photos first"
					: `Build slideshow · ${formatSeconds(each * chosen.length)}`}
			</Button>
		</div>
	);
}
