// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Changing a track's own settings (mixer, lock, colour, height). */
import { TracksSnapshotCommand } from "@/commands/timeline";
import type { EditorCore } from "@/core";
import type { TimelineTrack } from "@/timeline";
import { updateTrackInSceneTracks } from "./track-element-update";

/**
 * Patches one track. `history: false` changes it live (while dragging a
 * slider); finish with `history: true` and the value before the drag in
 * `from` so one undo step covers the whole drag.
 */
export function patchTrack(
	editor: EditorCore,
	trackId: string,
	patch: Partial<TimelineTrack>,
	{ history = true, from }: { history?: boolean; from?: Partial<TimelineTrack> } = {},
): void {
	const current = editor.scenes.getActiveScene().tracks;
	const before = from
		? updateTrackInSceneTracks({ tracks: current, trackId, update: (t) => ({ ...t, ...from }) as typeof t })
		: current;
	const after = updateTrackInSceneTracks({ tracks: current, trackId, update: (t) => ({ ...t, ...patch }) as typeof t });
	if (!history) {
		editor.timeline.updateTracks(after);
		return;
	}
	const command = new TracksSnapshotCommand({ before, after });
	command.label = "Track settings";
	editor.command.execute({ command });
}
