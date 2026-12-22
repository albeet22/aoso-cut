import { EditorCore } from "@/core";
import { Command, type CommandResult } from "@/commands/base-command";
import type { SceneTracks, TimelineElement } from "@/timeline";
import {
	findTrackInSceneTracks,
	updateElementInSceneTracks,
	updateTrackInSceneTracks,
} from "@/timeline";
import { applyElementUpdate } from "@/timeline/update-pipeline";
import { addMediaTime, roundMediaTime } from "@/wasm";

/**
 * A clip that got longer (slowed down, a longer photo) pushes the clips after
 * it along its track, instead of lying on top of them.
 */
export function makeRoomAfter({
	tracks,
	trackId,
	element,
}: {
	tracks: SceneTracks;
	trackId: string;
	element: TimelineElement;
}): SceneTracks {
	const track = findTrackInSceneTracks({ tracks, trackId });
	const later = (track?.elements ?? []).filter(
		(other) => other.id !== element.id && other.startTime >= element.startTime,
	);
	if (later.length === 0) return tracks;
	const nextStart = Math.min(...later.map((other) => other.startTime));
	const overlap = element.startTime + element.duration - nextStart;
	if (overlap <= 0) return tracks;
	const shift = roundMediaTime({ time: overlap });
	const laterIds = new Set(later.map((other) => other.id));
	return updateTrackInSceneTracks({
		tracks,
		trackId,
		update: (current) =>
			({
				...current,
				elements: (current.elements as TimelineElement[]).map((other) =>
					laterIds.has(other.id)
						? { ...other, startTime: addMediaTime({ a: other.startTime, b: shift }) }
						: other,
				),
			}) as typeof current,
	});
}

export class UpdateElementsCommand extends Command {
	private savedState: SceneTracks | null = null;
	private readonly updates: Array<{
		trackId: string;
		elementId: string;
		patch: Partial<TimelineElement>;
	}>;

	constructor({
		updates,
	}: {
		updates: Array<{
			trackId: string;
			elementId: string;
			patch: Partial<TimelineElement>;
		}>;
	}) {
		super();
		this.updates = updates;
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		this.savedState = editor.scenes.getActiveScene().tracks;
		let updatedTracks = this.savedState;

		for (const updateEntry of this.updates) {
			const currentTrack = findTrackInSceneTracks({
				tracks: updatedTracks,
				trackId: updateEntry.trackId,
			});
			const currentElement = currentTrack?.elements.find(
				(element) => element.id === updateEntry.elementId,
			);
			if (!currentTrack || !currentElement) {
				continue;
			}

			const nextElement = applyElementUpdate({
				element: currentElement,
				patch: updateEntry.patch,
				context: {
					tracks: updatedTracks,
					trackId: updateEntry.trackId,
				},
			});

			updatedTracks = updateElementInSceneTracks({
				tracks: updatedTracks,
				trackId: updateEntry.trackId,
				elementId: updateEntry.elementId,
				update: () => nextElement,
			});
			if (nextElement.duration > currentElement.duration) {
				updatedTracks = makeRoomAfter({
					tracks: updatedTracks,
					trackId: updateEntry.trackId,
					element: nextElement,
				});
			}
		}

		editor.timeline.updateTracks(updatedTracks);
		return undefined;
	}

	undo(): void {
		if (this.savedState) {
			const editor = EditorCore.getInstance();
			editor.timeline.updateTracks(this.savedState);
		}
	}
}
