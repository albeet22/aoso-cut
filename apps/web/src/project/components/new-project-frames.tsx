// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { editorHref } from "@/app-target";
import { useEditor } from "@/editor/use-editor";
import { getLanguage } from "@/i18n/language";
import { cn } from "@/utils/ui";

const FRAMES = [
	{ ratio: "9:16", hint: "TikTok, Reels, Shorts", width: 1080, height: 1920 },
	{ ratio: "4:5", hint: "Instagram portrait", width: 1080, height: 1350 },
	{ ratio: "1:1", hint: "Instagram post", width: 1080, height: 1080 },
	{ ratio: "16:9", hint: "YouTube", width: 1920, height: 1080 },
] as const;

/** New projects are named in the interface's language (the name is data, not translated later). */
export function defaultProjectName(): string {
	return getLanguage() === "ar" ? "مشروع جديد" : "New project";
}

/**
 * Starting a project is choosing a frame, so the choices are the frames
 * themselves, drawn to scale with a viewfinder's corners. The solid one
 * leaves the shape to the first video added.
 */
export function NewProjectFrames({ first }: { first: boolean }) {
	const editor = useEditor();
	const router = useRouter();
	const [busy, setBusy] = useState(false);

	const create = async (canvasSize?: { width: number; height: number }) => {
		if (busy) return;
		setBusy(true);
		try {
			const id = await editor.project.createNewProject({ name: defaultProjectName(), canvasSize });
			router.push(editorHref(id));
		} catch (error) {
			setBusy(false);
			toast.error("Failed to create project", {
				description: error instanceof Error ? error.message : "Please try again",
			});
		}
	};

	return (
		<section className={cn(
				"flex flex-col gap-4",
				first
					? "gap-7 [--frame-h:15rem] max-[820px]:gap-5 max-[820px]:[--frame-h:8.5rem]"
					: "[--frame-h:8rem] max-[820px]:[--frame-h:6rem]",
			)}
			data-new-project>
			{first && (
				<div className="flex flex-col gap-1">
					<h1 className="text-3xl leading-tight font-semibold max-[820px]:text-2xl">Pick a frame to start</h1>
					<p className="text-muted-foreground text-base">Or start without one: the first video you add sets it.</p>
				</div>
			)}
			<div className="scrollbar-hidden -mx-8 flex items-end gap-5 overflow-x-auto px-8 max-[820px]:-mx-4 max-[820px]:gap-4 max-[820px]:px-4">
				<button
					type="button"
					disabled={busy}
					onClick={() => void create()}
					className="bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring focus-visible:ring-offset-well flex h-[var(--frame-h)] w-52 shrink-0 cursor-pointer flex-col justify-between rounded-sm p-4 text-start outline-none focus-visible:ring-2 focus-visible:ring-offset-2 max-[820px]:w-36 max-[820px]:p-3"
				>
					<svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
						<path d="M12 3v18M3 12h18" />
					</svg>
					<span className="text-base leading-snug font-semibold">{first ? "Create your first project" : "New project"}</span>
				</button>
				{FRAMES.map((frame) => (
					<button
						key={frame.ratio}
						type="button"
						disabled={busy}
						aria-label={`New project ${frame.ratio}`}
						title={frame.hint}
						onClick={() => void create({ width: frame.width, height: frame.height })}
						style={{ aspectRatio: `${frame.width} / ${frame.height}` }}
						className="text-muted-foreground hover:text-foreground focus-visible:ring-ring hover:bg-background relative flex h-[var(--frame-h)] shrink-0 cursor-pointer items-center justify-center outline-none focus-visible:ring-2"
					>
						<ViewfinderCorners />
						<span className="text-foreground text-sm tabular-nums" dir="ltr">
							{frame.ratio}
						</span>
					</button>
				))}
			</div>
		</section>
	);
}

/** The four corner marks of a camera's viewfinder. */
function ViewfinderCorners() {
	const corner = "pointer-events-none absolute size-3.5 border-current";
	return (
		<>
			<span className={cn(corner, "top-0 left-0 border-t-[1.5px] border-l-[1.5px]")} />
			<span className={cn(corner, "top-0 right-0 border-t-[1.5px] border-r-[1.5px]")} />
			<span className={cn(corner, "bottom-0 left-0 border-b-[1.5px] border-l-[1.5px]")} />
			<span className={cn(corner, "right-0 bottom-0 border-r-[1.5px] border-b-[1.5px]")} />
		</>
	);
}
