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
		<div className="flex flex-col gap-3 border-b pb-5" data-lyric-video>
			<div className="flex flex-col">
				<span className="text-sm font-semibold">Lyric video</span>
				<span className="text-muted-foreground text-xs">The words of a song, line by line as they are sung.</span>
			</div>
			<Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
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
