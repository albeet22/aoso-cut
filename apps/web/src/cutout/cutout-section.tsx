// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useEditor } from "@/editor/use-editor";
import type { ImageElement, VideoElement } from "@/timeline";
import { cn } from "@/utils/ui";
import { CUTOUT_MODELS, type CutoutSubject } from "./models";
import { type CutoutProgress, cancelCutout, removeBackground } from "./run";

/** Chroma tab: remove the background of a photo or video on this device. */
export function CutoutSection({ element, trackId }: { element: VideoElement | ImageElement; trackId: string }) {
	const editor = useEditor();
	const [subject, setSubject] = useState<CutoutSubject>("people");
	const [progress, setProgress] = useState<CutoutProgress | null>(null);
	const cancelled = useRef(false);
	const busy = progress !== null;
	const model = CUTOUT_MODELS.find((m) => m.id === subject) ?? CUTOUT_MODELS[0];

	const run = async () => {
		cancelled.current = false;
		setProgress({ step: "working", progress: 0 });
		const started = performance.now();
		try {
			await removeBackground({ editor, trackId, element, subject, onProgress: setProgress });
			toast.success("Background removed", {
				description: `${Math.round((performance.now() - started) / 1000)} s. Put a photo, colour or video under it on the timeline.`,
			});
		} catch (error) {
			if (cancelled.current) return;
			const message = error instanceof Error ? error.message : String(error);
			toast.error("Couldn't remove the background", {
				description: /\b(429|503)\b/.test(message)
					? "The model download server is busy right now. Wait a few minutes and try again."
					: /fetch|network/i.test(message)
						? "The model couldn't be downloaded. Check the internet connection."
						: message,
			});
		} finally {
			setProgress(null);
		}
	};

	const status =
		progress?.step === "download"
			? { text: `Downloading the model (once): ${Math.round(progress.loaded / 1_048_576)} of ${Math.round(progress.total / 1_048_576)} MB`, value: (progress.loaded / Math.max(1, progress.total)) * 100 }
			: progress
				? { text: `Removing the background… ${Math.round(progress.progress * 100)}%`, value: progress.progress * 100 }
				: null;

	return (
		<div className="from-primary/15 m-3 flex flex-col gap-3 rounded-xl border bg-gradient-to-br to-transparent p-3" data-cutout>
			<div className="flex flex-col gap-0.5">
				<span className="text-sm font-semibold">Remove background</span>
				<span className="text-muted-foreground text-xs">
					{element.type === "video"
						? "Cuts out the subject in every frame. Works on this device: nothing is uploaded."
						: "Cuts out the subject. Works on this device: nothing is uploaded."}
				</span>
			</div>
			<div className="flex gap-1.5">
				{CUTOUT_MODELS.map((m) => (
					<button
						key={m.id}
						type="button"
						disabled={busy}
						aria-pressed={subject === m.id}
						onClick={() => setSubject(m.id)}
						className={cn(
							"rounded-full border px-3 py-1.5 text-xs disabled:opacity-50",
							subject === m.id ? "border-primary bg-primary/15 text-primary" : "border-border",
						)}
					>
						{m.label}
					</button>
				))}
			</div>
			<span className="text-muted-foreground -mt-1 text-xs">{model.hint}</span>
			{status ? (
				<div className="flex flex-col gap-2" data-cutout-progress>
					<span className="text-xs">{status.text}</span>
					<Progress value={status.value} />
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							cancelled.current = true;
							cancelCutout();
							setProgress(null);
						}}
					>
						Cancel
					</Button>
				</div>
			) : (
				<Button onClick={() => void run()} data-cutout-start>
					Remove background
				</Button>
			)}
			{element.type === "video" && !busy && (
				<span className="text-muted-foreground text-xs">Long videos take a while on phones; shorter clips are quicker.</span>
			)}
		</div>
	);
}
