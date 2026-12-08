// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import {
	Command,
	createElementSelectionResult,
	type CommandResult,
} from "@/commands/base-command";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { EditorCore } from "@/core";
import type { MediaTime } from "@/wasm";
import { SplitElementsCommand } from "./split-elements";

/**
 * Splits a clip at `time`, puts a still frame of `duration` there and pushes
 * the rest of that track later by the same amount — one undo step.
 */
export class FreezeFrameCommand extends Command {
	private savedState: SceneTracks | null = null;

	constructor(
		private readonly params: {
			trackId: string;
			elementId: string;
			time: MediaTime;
			still: TimelineElement;
		},
	) {
		super();
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		this.savedState = editor.scenes.getActiveScene().tracks;
		const { trackId, elementId, time, still } = this.params;

		new SplitElementsCommand({
			elements: [{ trackId, elementId }],
			splitTime: time,
		}).execute();

		const afterSplit = editor.scenes.getActiveScene().tracks;
		editor.timeline.updateTracks(
			insertWithRipple({ tracks: afterSplit, trackId, time, still }),
		);
		return createElementSelectionResult([{ trackId, elementId: still.id }]);
	}

	undo(): void {
		if (this.savedState) {
			EditorCore.getInstance().timeline.updateTracks(this.savedState);
		}
	}
}

/** Shift everything on the track that starts at or after `time`, then insert. */
export function insertWithRipple({
	tracks,
	trackId,
	time,
	still,
}: {
	tracks: SceneTracks;
	trackId: string;
	time: MediaTime;
	still: TimelineElement;
}): SceneTracks {
	const shift = still.duration as number;
	const update = <T extends { id: string; elements: TimelineElement[] }>(track: T): T => {
		if (track.id !== trackId) return track;
		const moved = track.elements.map((element) =>
			(element.startTime as number) >= (time as number) - 1e-6
				? { ...element, startTime: ((element.startTime as number) + shift) as MediaTime }
				: element,
		);
		const elements = [...moved, { ...still, startTime: time }].sort(
			(a, b) => (a.startTime as number) - (b.startTime as number),
		);
		return { ...track, elements } as T;
	};
	return {
		...tracks,
		overlay: tracks.overlay.map((track) => update(track as never)) as SceneTracks["overlay"],
		main: update(tracks.main as never) as SceneTracks["main"],
		audio: tracks.audio.map((track) => update(track as never)) as SceneTracks["audio"],
	};
}
