// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Readable names for undo-history steps. */
import * as C from "@/commands";
import type { Command } from "@/commands";

type Ctor = abstract new (...args: never[]) => Command;

const LABELS: Array<[Ctor, string]> = [
	[C.InsertElementCommand, "Add clip"],
	[C.DeleteElementsCommand, "Delete"],
	[C.DuplicateElementsCommand, "Duplicate"],
	[C.MoveElementCommand, "Move"],
	[C.SplitElementsCommand, "Split"],
	[C.PasteCommand, "Paste"],
	[C.UpdateElementsCommand, "Change clip"],
	[C.AddTrackCommand, "Add track"],
	[C.RemoveTrackCommand, "Delete track"],
	[C.ToggleTrackMuteCommand, "Mute track"],
	[C.ToggleTrackVisibilityCommand, "Hide track"],
	[C.TracksSnapshotCommand, "Edit timeline"],
	[C.UpsertKeyframeCommand, "Keyframe"],
	[C.RemoveKeyframeCommand, "Remove keyframe"],
	[C.RetimeKeyframeCommand, "Move keyframe"],
	[C.PasteKeyframesCommand, "Paste keyframes"],
	[C.UpdateScalarKeyframeCurveCommand, "Keyframe curve"],
	[C.AddClipEffectCommand, "Add effect"],
	[C.RemoveClipEffectCommand, "Remove effect"],
	[C.ToggleClipEffectCommand, "Effect on/off"],
	[C.UpdateClipEffectParamsCommand, "Change effect"],
	[C.ReorderClipEffectsCommand, "Reorder effects"],
	[C.RemoveMaskCommand, "Remove mask"],
	[C.ToggleMaskInvertedCommand, "Invert mask"],
	[C.ToggleBookmarkCommand, "Bookmark"],
	[C.MoveBookmarkCommand, "Move bookmark"],
	[C.RemoveBookmarkCommand, "Remove bookmark"],
	[C.UpdateBookmarkCommand, "Edit bookmark"],
	[C.AddMediaAssetCommand, "Import media"],
	[C.RemoveMediaAssetCommand, "Remove media"],
	[C.CreateSceneCommand, "New scene"],
	[C.DeleteSceneCommand, "Delete scene"],
	[C.RenameSceneCommand, "Rename scene"],
	[C.UpdateProjectSettingsCommand, "Project settings"],
	[C.ToggleSourceAudioSeparationCommand, "Separate audio"],
];

export function commandLabel(command: Command): string {
	if (command.label) return command.label;
	if (command instanceof C.BatchCommand) {
		const inner = command.commands;
		if (inner.length === 0) return "Changes";
		const first = commandLabel(inner[0]);
		return inner.length > 1 && inner.every((c) => commandLabel(c) === first) ? `${first} ×${inner.length}` : first;
	}
	for (const [ctor, label] of LABELS) {
		if (command instanceof ctor) return label;
	}
	return "Change";
}
