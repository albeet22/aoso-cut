import { relinkCopies } from "@/stage/copies";
import {
	Command,
	createElementSelectionResult,
	type CommandResult,
} from "@/commands/base-command";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { generateUUID } from "@/utils/id";
import { EditorCore } from "@/core";
import { applyPlacement, resolveTrackPlacement } from "@/timeline/placement";
import { cloneAnimations } from "@/animation";
import type { MediaTime } from "@/wasm";

interface DuplicateElementsParams {
	elements: { trackId: string; elementId: string }[];
}

export class DuplicateElementsCommand extends Command {
	private duplicatedElements: { trackId: string; elementId: string }[] = [];
	private savedState: SceneTracks | null = null;
	private elements: DuplicateElementsParams["elements"];

	constructor({ elements }: DuplicateElementsParams) {
		super();
		this.elements = elements;
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		this.savedState = editor.scenes.getActiveScene().tracks;
		this.duplicatedElements = [];

		let updatedTracks = this.savedState;
		const copies = new Map<string, string>();

		for (const track of [
			...this.savedState.overlay,
			this.savedState.main,
			...this.savedState.audio,
		]) {
			const elementsToDuplicate = this.elements.filter(
				(elementEntry) => elementEntry.trackId === track.id,
			);

			if (elementsToDuplicate.length === 0) {
				continue;
			}

			const elementIdsToDuplicate = new Set(
				elementsToDuplicate.map((element) => element.elementId),
			);
			const newTrackElements: TimelineElement[] = [];
			const sameTrackElements: TimelineElement[] = [];
			const occupied = track.elements.map((element) => ({
				start: element.startTime as number,
				end: (element.startTime as number) + (element.duration as number),
			}));

			for (const element of track.elements) {
				if (!elementIdsToDuplicate.has(element.id)) {
					continue;
				}

				const newId = generateUUID();
				copies.set(element.id, newId);
				// Like other editors: put the copy right after the original on the
				// same track when that space is free; otherwise on a new track.
				const afterStart = ((element.startTime as number) + (element.duration as number)) as number;
				const afterEnd = afterStart + (element.duration as number);
				const isFree = occupied.every(
					(span) => afterEnd <= span.start + 1e-6 || afterStart >= span.end - 1e-6,
				);
				if (isFree) {
					occupied.push({ start: afterStart, end: afterEnd });
					sameTrackElements.push(
						buildDuplicateElement({
							element,
							id: newId,
							startTime: afterStart as MediaTime,
						}),
					);
					continue;
				}
				newTrackElements.push(
					buildDuplicateElement({
						element,
						id: newId,
						startTime: element.startTime,
					}),
				);
			}

			if (sameTrackElements.length > 0) {
				updatedTracks = appendToTrack({
					tracks: updatedTracks,
					trackId: track.id,
					elements: sameTrackElements,
				});
				for (const element of sameTrackElements) {
					this.duplicatedElements.push({ trackId: track.id, elementId: element.id });
				}
			}
			if (newTrackElements.length === 0) {
				continue;
			}

			const placementResult = resolveTrackPlacement({
				tracks: updatedTracks,
				trackType: track.type,
				timeSpans: [],
				strategy: { type: "alwaysNew", position: "highest" },
			});
			if (!placementResult || placementResult.kind !== "newTrack") {
				continue;
			}

			const applied = applyPlacement({
				tracks: updatedTracks,
				placementResult,
				elements: newTrackElements,
			});
			if (!applied) {
				continue;
			}

			updatedTracks = applied.updatedTracks;

			for (const element of newTrackElements) {
				this.duplicatedElements.push({
					trackId: applied.targetTrackId,
					elementId: element.id,
				});
			}
		}

		editor.timeline.updateTracks(relinkCopies(updatedTracks, copies));

		if (this.duplicatedElements.length > 0) {
			return createElementSelectionResult(this.duplicatedElements);
		}
		return undefined;
	}

	undo(): void {
		if (this.savedState) {
			const editor = EditorCore.getInstance();
			editor.timeline.updateTracks(this.savedState);
		}
	}

	getDuplicatedElements(): { trackId: string; elementId: string }[] {
		return this.duplicatedElements;
	}
}

function buildDuplicateElement({
	element,
	id,
	startTime,
}: {
	element: TimelineElement;
	id: string;
	startTime: MediaTime;
}): TimelineElement {
	return {
		...element,
		id,
		startTime,
		animations: cloneAnimations({
			animations: element.animations,
			shouldRegenerateKeyframeIds: true,
		}),
	};
}

function appendToTrack({
	tracks,
	trackId,
	elements,
}: {
	tracks: SceneTracks;
	trackId: string;
	elements: TimelineElement[];
}): SceneTracks {
	const add = <T extends { id: string; elements: TimelineElement[] }>(track: T): T =>
		track.id === trackId
			? ({
					...track,
					elements: [...track.elements, ...elements].sort(
						(a, b) => (a.startTime as number) - (b.startTime as number),
					),
				} as T)
			: track;
	return {
		...tracks,
		overlay: tracks.overlay.map((track) => add(track as never)) as SceneTracks["overlay"],
		main: add(tracks.main as never) as SceneTracks["main"],
		audio: tracks.audio.map((track) => add(track as never)) as SceneTracks["audio"],
	};
}
