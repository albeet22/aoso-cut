// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { makeLyricVideo } from "./lyric-video";

/** Templates panel: a song in, a lyric video out. */
export function LyricVideoCard() {
	const editor = useEditor();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	return (
		<div className="flex flex-col gap-2 rounded-xl border bg-gradient-to-br from-violet-500/15 to-transparent p-3" data-lyric-video>
			<span className="text-sm font-semibold">Lyric video</span>
			<span className="text-muted-foreground text-xs">
				Pick a song: its words appear line by line in a glowing script over a moving background. The lyrics are heard on this device.
			</span>
			<Button disabled={busy} onClick={() => input.current?.click()}>
				Choose a song
			</Button>
			<input
				ref={input}
				type="file"
				accept="audio/*,video/*,.mp3,.m4a,.wav,.ogg,.opus,.flac"
				className="hidden"
				onChange={(event) => {
					const file = event.target.files?.[0];
					event.target.value = "";
					if (!file) return;
					setBusy(true);
					void makeLyricVideo(editor, file).finally(() => setBusy(false));
				}}
			/>
		</div>
	);
}
