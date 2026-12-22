// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useMemo } from "react";
import { useEditor } from "@/editor/use-editor";
import { usePreviewFrames } from "@/preview-art/frames";
import { cn } from "@/utils/ui";

/**
 * The progress of an export: the project's own frame, dim where the video is
 * still to be made and in full colour behind the cut line that crosses it.
 */
export function DevelopingFrame({
	progress,
	thumbnail,
	failed = false,
	className,
}: {
	/** 0 to 1. */
	progress: number;
	thumbnail: string | null;
	failed?: boolean;
	className?: string;
}) {
	const canvas = useEditor((e) => e.project.getActiveOrNull()?.settings.canvasSize ?? null);
	const width = canvas?.width ?? 16;
	const height = canvas?.height ?? 9;
	const done = Math.max(0, Math.min(1, progress));
	const footage = usePreviewFrames();
	const picture = useMemo(() => thumbnail ?? footage?.a.toDataURL("image/jpeg") ?? null, [thumbnail, footage]);
	return (
		<div
			className={cn("bg-well relative mx-auto max-w-full overflow-hidden rounded-sm", className)}
			style={{ aspectRatio: `${width} / ${height}`, width: height > width ? undefined : "100%", height: height > width ? "100vh" : undefined }}
			dir="ltr"
			aria-hidden="true"
		>
			{picture ? (
				<>
					<img src={picture} alt="" className="absolute inset-0 size-full object-cover opacity-25 grayscale" />
					<img
						src={picture}
						alt=""
						className="absolute inset-0 size-full object-cover"
						style={{ clipPath: `inset(0 ${(1 - done) * 100}% 0 0)` }}
					/>
				</>
			) : (
				<div className="bg-foreground/80 absolute inset-0" style={{ clipPath: `inset(0 ${(1 - done) * 100}% 0 0)` }} />
			)}
			{(done < 1 || failed) && (
				<div
					className={cn("absolute inset-y-0 w-0.5 -translate-x-1/2", failed ? "bg-destructive" : "bg-mark")}
					style={{ left: `${done * 100}%` }}
				/>
			)}
		</div>
	);
}
