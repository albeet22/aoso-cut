// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { fitClipsToBeatsWithToast, makeBeatVideo } from "./index";

/** Templates panel: the one-tap beat video, and syncing what is already there. */
export function BeatVideoCard() {
	const editor = useEditor();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const hasClips = useEditor((e) => e.scenes.getActiveScene().tracks.main.elements.length > 0);
	const hasSong = useEditor((e) => e.scenes.getActiveScene().tracks.audio.some((t) => t.elements.length > 0));

	const run = async (job: () => Promise<void>) => {
		setBusy(true);
		try {
			await job();
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="from-primary/15 flex flex-col gap-2 rounded-xl border bg-gradient-to-br to-transparent p-3" data-beat-video>
			<span className="text-sm font-semibold">Beat video</span>
			<span className="text-muted-foreground text-xs">
				Pick photos and videos, and a song if you like. Every picture changes on the beat. No song? An upbeat track is made for you.
			</span>
			<Button disabled={busy} onClick={() => input.current?.click()}>
				Choose photos, videos and a song
			</Button>
			{hasClips && hasSong && (
				<Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => fitClipsToBeatsWithToast(editor))}>
					Sync my clips to the song
				</Button>
			)}
			<input
				ref={input}
				type="file"
				accept="image/*,video/*,audio/*"
				multiple
				className="hidden"
				onChange={(event) => {
					const files = Array.from(event.target.files ?? []);
					event.target.value = "";
					if (files.length) void run(() => makeBeatVideo(editor, files));
				}}
			/>
		</div>
	);
}
