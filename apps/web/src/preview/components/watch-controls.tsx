// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import { invokeAction } from "@/actions";
import { PauseSolidIcon, PlaySolidIcon } from "@/components/editor/tool-icons";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";
import { type MediaTime, mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";

const HIDE_AFTER_MS = 2500;

function clock(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Watching on a phone: the video alone. A tap shows the controls (play, the
 * place in the video, close); they leave again while it plays.
 */
export function WatchControls({ onClose }: { onClose: () => void }) {
	const editor = useEditor();
	const isPlaying = useEditor((e) => e.playback.getIsPlaying());
	const total = useEditor((e) => mediaTimeToSeconds({ time: e.timeline.getTotalDuration() }));
	const [now, setNow] = useState(() => mediaTimeToSeconds({ time: editor.playback.getCurrentTime() }));
	const [shown, setShown] = useState(true);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useEffect(() => {
		const update = (time: MediaTime) => setNow(mediaTimeToSeconds({ time }));
		const offUpdate = editor.playback.onUpdate(update);
		const offSeek = editor.playback.onSeek(update);
		return () => {
			offUpdate();
			offSeek();
		};
	}, [editor.playback]);

	// Out of the way once it plays; back when it stops.
	useEffect(() => {
		clearTimeout(timer.current);
		if (!isPlaying) setShown(true);
		else if (shown) timer.current = setTimeout(() => setShown(false), HIDE_AFTER_MS);
		return () => clearTimeout(timer.current);
	}, [isPlaying, shown]);

	return (
		<div className="absolute inset-0 z-10 text-white" data-watch-controls>
			<button
				type="button"
				className="absolute inset-0"
				aria-label={shown ? "Hide the controls" : "Show the controls"}
				onClick={() => setShown((on) => !on)}
			/>
			<div className={cn("transition-opacity duration-200", !shown && "pointer-events-none opacity-0")}>
				<button
					type="button"
					aria-label="Close full screen"
					onClick={onClose}
					className="absolute end-3 top-[calc(var(--app-top)+0.75rem)] flex size-11 items-center justify-center rounded-md bg-black/50"
				>
					<HugeiconsIcon icon={Cancel01Icon} className="size-6" />
				</button>
				<button
					type="button"
					aria-label={isPlaying ? "Pause" : "Play"}
					onClick={() => invokeAction("toggle-play")}
					className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50"
				>
					{isPlaying ? <PauseSolidIcon className="size-8" /> : <PlaySolidIcon className="size-8" />}
				</button>
				<div
					dir="ltr"
					className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-black/50 px-4 pt-3 pb-[calc(var(--app-bottom)+0.75rem)] font-mono text-xs tabular-nums"
				>
					<span>{clock(now)}</span>
					<Slider
						aria-label="Place in the video"
						min={0}
						max={Math.max(0.01, total)}
						step={0.01}
						value={[Math.min(now, total)]}
						onValueChange={([seconds]) => editor.playback.seek({ time: mediaTimeFromSeconds({ seconds }) })}
						className="[&_[role=slider]]:bg-white"
					/>
					<span>{clock(total)}</span>
				</div>
			</div>
		</div>
	);
}
