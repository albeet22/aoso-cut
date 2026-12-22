// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { FileMusicIcon } from "@hugeicons/core-free-icons";
import { useRef, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { MakerTile } from "@/templates/components/maker-tile";
import { makeLyricVideo } from "./lyric-video";

/** Templates panel: a song in, a lyric video out. */
export function LyricVideoTile() {
	const editor = useEditor();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	return (
		<div className="grid" data-lyric-video>
			<MakerTile icon={FileMusicIcon} title="Lyric video" hint="A song, its words written out" disabled={busy} onClick={() => input.current?.click()} />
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
