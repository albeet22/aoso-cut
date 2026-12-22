// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { ArrowTurnBackwardIcon, ArrowTurnForwardIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { invokeAction } from "@/actions";
import { PauseSolidIcon, PlaySolidIcon } from "@/components/editor/tool-icons";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";

type Look = { className?: string; iconClassName?: string };

/** Undo and redo, side by side. Back is to the left in every language, as on a tape machine. */
export function HistoryButtons({ className = "size-9", iconClassName = "!size-[1.15rem]" }: Look) {
	const canUndo = useEditor((e) => e.command.canUndo());
	const canRedo = useEditor((e) => e.command.canRedo());
	return (
		<span className="flex items-center" dir="ltr">
			<Button variant="text" size="icon" className={className} aria-label="Undo" title="Undo" disabled={!canUndo} onClick={() => invokeAction("undo")}>
				<HugeiconsIcon icon={ArrowTurnBackwardIcon} className={iconClassName} />
			</Button>
			<Button variant="text" size="icon" className={className} aria-label="Redo" title="Redo" disabled={!canRedo} onClick={() => invokeAction("redo")}>
				<HugeiconsIcon icon={ArrowTurnForwardIcon} className={iconClassName} />
			</Button>
		</span>
	);
}

export function PlayButton({ className, iconClassName = "!size-5" }: Look) {
	const isPlaying = useEditor((e) => e.playback.getIsPlaying());
	const Icon = isPlaying ? PauseSolidIcon : PlaySolidIcon;
	return (
		<Button
			variant="text"
			size="icon"
			className={className}
			aria-label={isPlaying ? "Pause" : "Play"}
			title={isPlaying ? "Pause" : "Play"}
			onClick={() => invokeAction("toggle-play")}
		>
			<Icon className={iconClassName} />
		</Button>
	);
}
