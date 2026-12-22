// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { AudioWave01Icon } from "@hugeicons/core-free-icons";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { MakerTile } from "@/templates/components/maker-tile";
import { fitClipsToBeatsWithToast, makeBeatVideo } from "./index";

/** Templates panel: pictures and a song in, a video cut to the beat out. */
export function BeatVideoTile() {
	const editor = useEditor();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	return (
		<div className="grid" data-beat-video>
			<MakerTile
				icon={AudioWave01Icon}
				title="Beat video"
				hint="Photos, videos and a song"
				disabled={busy}
				onClick={() => input.current?.click()}
			/>
			<input
				ref={input}
				type="file"
				accept="image/*,video/*,audio/*"
				multiple
				className="hidden"
				onChange={(event) => {
					const files = Array.from(event.target.files ?? []);
					event.target.value = "";
					if (files.length === 0) return;
					setBusy(true);
					void makeBeatVideo(editor, files).finally(() => setBusy(false));
				}}
			/>
		</div>
	);
}

/** For what is on the timeline already: moves the cuts onto the song's beats. */
export function SyncToSongButton() {
	const editor = useEditor();
	const [busy, setBusy] = useState(false);
	const hasClips = useEditor((e) => e.scenes.getActiveScene().tracks.main.elements.length > 1);
	const hasSong = useEditor((e) => e.scenes.getActiveScene().tracks.audio.some((t) => t.elements.length > 0));
	if (!hasClips || !hasSong) return null;
	return (
		<Button
			variant="secondary"
			disabled={busy}
			onClick={() => {
				setBusy(true);
				void fitClipsToBeatsWithToast(editor).finally(() => setBusy(false));
			}}
		>
			Sync my clips to the song
		</Button>
	);
}
