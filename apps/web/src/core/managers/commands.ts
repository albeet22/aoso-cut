import type { EditorCore } from "@/core";
import type { Command, CommandResult } from "@/commands";
import type { EditorSelectionSnapshot } from "@/selection/editor-selection";
import { applyRippleAdjustments, computeRippleAdjustments } from "@/ripple";
import { settleMainTrack } from "@/timeline/magnet";
import type { SceneTracks } from "@/timeline/types";

interface CommandHistoryEntry {
	command: Command;
	/** When it was done (ms since epoch). */
	at?: number;
	previousSelection: EditorSelectionSnapshot;
	selectionOverride?: EditorSelectionSnapshot;
	/** The scene the step was done in: undo and redo go back to it first. */
	sceneId?: string;
	/** The timeline before and after the step (ids included), so Redo gives back exactly the same clips. */
	tracksBefore?: SceneTracks;
	tracksAfter?: SceneTracks;
}

export class CommandManager {
	public isRippleEnabled = false;
	/** The main track closes gaps by itself and carries what lies over it along. */
	public isMagnetEnabled = false;
	private history: CommandHistoryEntry[] = [];
	private redoStack: CommandHistoryEntry[] = [];
	private reactors: Array<() => void> = [];
	private listeners = new Set<() => void>();

	/** Notified whenever the undo history changes. */
	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private changed(): void {
		for (const listener of this.listeners) listener();
	}

	/** Steps done (oldest first) and steps that can be redone (next first). */
	getHistory(): { done: Array<{ command: Command; at?: number }>; undone: Array<{ command: Command; at?: number }> } {
		return {
			done: this.history.map(({ command, at }) => ({ command, at })),
			undone: [...this.redoStack].reverse().map(({ command, at }) => ({ command, at })),
		};
	}

	/** Moves to just after step `index` of the done list (-1 = before everything). */
	jumpTo(index: number): void {
		while (this.history.length - 1 > index && this.history.length > 0) this.undo();
	}

	/** Redoes the next `count` undone steps. */
	redoSteps(count: number): void {
		for (let i = 0; i < count && this.redoStack.length > 0; i++) this.redo();
	}

	constructor(private editor: EditorCore) {}

	execute({ command }: { command: Command }): Command {
		const sceneBefore = this.editor.scenes.getActiveSceneOrNull();
		const beforeTracks = command.setsFinishedTimeline ? null : (sceneBefore?.tracks ?? null);
		const previousSelection = this.getSelectionSnapshot();
		const result = command.execute();
		this.closeGaps({ beforeTracks });
		const selectionOverride = this.applySelectionOverride(result);
		this.runReactors();
		const sceneAfter = this.editor.scenes.getActiveSceneOrNull();
		const sameScene = !!sceneBefore && sceneBefore.id === sceneAfter?.id;
		this.history.push({
			command,
			previousSelection,
			selectionOverride,
			at: Date.now(),
			sceneId: sceneBefore?.id,
			...(sameScene && { tracksBefore: sceneBefore.tracks, tracksAfter: sceneAfter?.tracks }),
		});
		this.redoStack = [];
		this.changed();
		return command;
	}

	push({ command }: { command: Command }): void {
		this.history.push({
			command,
			previousSelection: this.getSelectionSnapshot(),
			at: Date.now(),
			sceneId: this.editor.scenes.getActiveSceneOrNull()?.id,
		});
		this.redoStack = [];
		this.changed();
	}

	registerReactor(reactor: () => void): void {
		this.reactors.push(reactor);
	}

	undo(): void {
		if (this.history.length === 0) return;
		const entry = this.history.pop();
		if (entry) this.showScene(entry.sceneId);
		entry?.command.undo();
		if (entry) {
			// Only restore selection for commands that explicitly changed it.
			// Commands without selection intent leave selection untouched,
			// preserving any UI-driven selection changes (clicks, box select)
			// that happened between commands. Commands that remove editor-owned
			// selection targets must declare a selection override to clear stale refs.
			if (entry.selectionOverride !== undefined) {
				this.editor.selection.restoreSnapshot({
					snapshot: entry.previousSelection,
				});
			}
			this.redoStack.push(entry);
		}
		this.changed();
	}

	redo(): void {
		if (this.redoStack.length === 0) return;
		const entry = this.redoStack.pop();
		if (!entry) {
			return;
		}
		this.showScene(entry.sceneId);

		const sceneBefore = this.editor.scenes.getActiveSceneOrNull();
		const previousSelection = this.getSelectionSnapshot();
		const result = entry.command.redo();
		let selectionOverride: EditorSelectionSnapshot | undefined;
		// Commands make new ids each time they run (the right half of a split, a
		// pasted clip). Later steps point at the first ids, so put back the exact
		// timeline this step made the first time.
		const isReplay =
			!!entry.tracksAfter &&
			!!sceneBefore &&
			sceneBefore.id === entry.sceneId &&
			sceneBefore.tracks === entry.tracksBefore;
		if (isReplay && entry.tracksAfter) {
			if (this.editor.scenes.getActiveSceneOrNull()?.tracks !== entry.tracksAfter) {
				this.editor.timeline.updateTracks(entry.tracksAfter);
			}
			if (entry.selectionOverride) {
				this.editor.selection.restoreSnapshot({ snapshot: entry.selectionOverride });
				selectionOverride = entry.selectionOverride;
			}
		} else {
			this.closeGaps({
				beforeTracks: entry.command.setsFinishedTimeline ? null : (sceneBefore?.tracks ?? null),
			});
			selectionOverride = this.applySelectionOverride(result);
			this.runReactors();
		}

		const sceneAfter = this.editor.scenes.getActiveSceneOrNull();
		const sameScene = !!sceneBefore && sceneBefore.id === sceneAfter?.id;
		this.history.push({
			command: entry.command,
			previousSelection,
			selectionOverride,
			at: entry.at,
			sceneId: entry.sceneId,
			...(sameScene && { tracksBefore: sceneBefore.tracks, tracksAfter: sceneAfter?.tracks }),
		});
		this.changed();
	}

	/** Goes to the scene a step belongs to (history covers every scene of the project). */
	private showScene(sceneId: string | undefined): void {
		if (!sceneId) return;
		const { scenes } = this.editor;
		if (scenes.getActiveSceneOrNull()?.id === sceneId) return;
		if (!scenes.getScenes().some((scene) => scene.id === sceneId)) return;
		void scenes.switchToScene({ sceneId });
	}

	canUndo(): boolean {
		return this.history.length > 0;
	}

	canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	clear(): void {
		this.history = [];
		this.redoStack = [];
		this.changed();
	}

	private getSelectionSnapshot(): EditorSelectionSnapshot {
		return this.editor.selection.getSnapshot();
	}

	private applySelectionOverride(
		result: CommandResult | undefined,
	): EditorSelectionSnapshot | undefined {
		if (!result?.selection) {
			return undefined;
		}
		return this.editor.selection.applySelectionPatch({
			patch: result.selection,
		});
	}

	private runReactors(): void {
		for (const reactor of this.reactors) {
			reactor();
		}
	}

	private closeGaps({
		beforeTracks,
	}: {
		beforeTracks: SceneTracks | null;
	}): void {
		const afterTracks = this.editor.scenes.getActiveSceneOrNull()?.tracks;
		if (!beforeTracks || !afterTracks || afterTracks === beforeTracks) {
			return;
		}
		if (!this.isRippleEnabled) {
			if (!this.isMagnetEnabled) return;
			const settled = settleMainTrack({ before: beforeTracks, after: afterTracks });
			if (settled !== afterTracks) this.editor.timeline.updateTracks(settled);
			return;
		}
		const adjustments = computeRippleAdjustments({
			beforeTracks,
			afterTracks,
		});
		if (adjustments.length === 0) {
			return;
		}

		const tracksWithRipple = applyRippleAdjustments({
			tracks: afterTracks,
			adjustments,
		});
		this.editor.timeline.updateTracks(tracksWithRipple);
	}
}
