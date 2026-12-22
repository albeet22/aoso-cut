import type { SceneTracks } from "@/timeline";
import { getTrackTypeForElementType } from "@/timeline/placement/compatibility";
import { canPlaceTimeSpansOnTrack } from "@/timeline/placement/overlap";
import type {
	GroupMoveResult,
	MoveGroup,
	PlannedElementMove,
	PlannedTrackCreation,
} from "./types";
import {
	getDisplayTracks,
	getTrackPlacementByDisplayIndex,
	getTrackPlacementById,
} from "./track-placement";
import {
	addMediaTime,
	maxMediaTime,
	type MediaTime,
	subMediaTime,
	ZERO_MEDIA_TIME,
} from "@/wasm";

type GroupMoveTarget =
	| {
			kind: "existingTrack";
			anchorTargetTrackId: string;
	  }
	| {
			kind: "newTracks";
			anchorInsertIndex: number;
			newTrackIds: string[];
	  };

export function resolveGroupMove({
	group,
	tracks,
	anchorStartTime,
	target,
}: {
	group: MoveGroup;
	tracks: SceneTracks;
	anchorStartTime: MediaTime;
	target: GroupMoveTarget;
}): GroupMoveResult | null {
	if (target.kind === "newTracks") {
		return resolveNewTrackMove({
			group,
			tracks,
			anchorStartTime,
			anchorInsertIndex: target.anchorInsertIndex,
			newTrackIds: target.newTrackIds,
		});
	}

	return resolveExistingTrackMove({
		group,
		tracks,
		anchorStartTime,
		anchorTargetTrackId: target.anchorTargetTrackId,
	});
}

function resolveExistingTrackMove({
	group,
	tracks,
	anchorStartTime,
	anchorTargetTrackId,
}: {
	group: MoveGroup;
	tracks: SceneTracks;
	anchorStartTime: MediaTime;
	anchorTargetTrackId: string;
}): GroupMoveResult | null {
	const anchorTargetPlacement = getTrackPlacementById({
		tracks,
		trackId: anchorTargetTrackId,
	});
	if (!anchorTargetPlacement) {
		return null;
	}

	const targetTrackIdsByElementId = resolveExistingTrackIdsByElementId({
		group,
		tracks,
		anchorTargetDisplayIndex: anchorTargetPlacement.displayIndex,
	});
	if (!targetTrackIdsByElementId) {
		return null;
	}

	const clampedAnchorStartTime = clampAnchorStartTime({
		group,
		tracks,
		anchorStartTime,
		targetTrackIdsByElementId,
	});

	const moves = group.members.map((member) => ({
		sourceTrackId: member.trackId,
		targetTrackId:
			targetTrackIdsByElementId.get(member.elementId) ?? member.trackId,
		elementId: member.elementId,
		newStartTime: addMediaTime({
			a: clampedAnchorStartTime,
			b: member.timeOffset,
		}),
	}));

	if (!canApplyMovesToExistingTracks({ tracks, moves })) {
		return null;
	}

	return {
		moves,
		createTracks: [],
		targetSelection: moves.map(({ elementId, targetTrackId }) => ({
			trackId: targetTrackId,
			elementId,
		})),
	};
}

function resolveNewTrackMove({
	group,
	tracks,
	anchorStartTime,
	anchorInsertIndex,
	newTrackIds,
}: {
	group: MoveGroup;
	tracks: SceneTracks;
	anchorStartTime: MediaTime;
	anchorInsertIndex: number;
	newTrackIds: string[];
}): GroupMoveResult | null {
	// Clips of one track stay together on one new track. Sound clips selected
	// with a picture (or the other way round) keep their own tracks.
	const anchorIsAudio = group.anchor.trackSection === "audio";
	const rows = getRows({ group }).filter((row) => row.isAudio === anchorIsAudio);
	const anchorRowIndex = rows.findIndex((row) => row.trackId === group.anchor.trackId);
	if (anchorRowIndex < 0 || newTrackIds.length < rows.length) {
		return null;
	}

	const blockStartIndex = anchorIsAudio
		? clampAudioInsertIndex({
				tracks,
				insertIndex: anchorInsertIndex - anchorRowIndex,
			})
		: Math.max(
				0,
				Math.min(anchorInsertIndex - anchorRowIndex, tracks.overlay.length),
			);

	const createTracks: PlannedTrackCreation[] = rows.map((row, rowIndex) => ({
		id: newTrackIds[rowIndex],
		type: row.trackType,
		index: blockStartIndex + rowIndex,
	}));
	const newTrackIdBySource = new Map(rows.map((row, rowIndex) => [row.trackId, newTrackIds[rowIndex]]));
	const targetTrackIdsByElementId = new Map(
		group.members.map((member) => [
			member.elementId,
			newTrackIdBySource.get(member.trackId) ?? member.trackId,
		]),
	);
	const clampedAnchorStartTime = clampAnchorStartTime({
		group,
		tracks,
		anchorStartTime,
		targetTrackIdsByElementId,
	});
	const moves = group.members.map((member) => ({
		sourceTrackId: member.trackId,
		targetTrackId: targetTrackIdsByElementId.get(member.elementId) ?? member.trackId,
		elementId: member.elementId,
		newStartTime: addMediaTime({
			a: clampedAnchorStartTime,
			b: member.timeOffset,
		}),
	}));
	const newIds = new Set(newTrackIds);
	const staying = moves.filter((move) => !newIds.has(move.targetTrackId));
	if (
		!canApplyMovesToExistingTracks({
			tracks,
			moves: staying,
			movingElementIds: new Set(moves.map((move) => move.elementId)),
		})
	) {
		return null;
	}

	return {
		moves,
		createTracks,
		targetSelection: moves.map(({ elementId, targetTrackId }) => ({
			trackId: targetTrackId,
			elementId,
		})),
	};
}

interface GroupRow {
	trackId: string;
	trackType: ReturnType<typeof getTrackTypeForElementType>;
	displayIndex: number;
	isAudio: boolean;
}

/** The tracks the moving clips are on, top to bottom. */
function getRows({ group }: { group: MoveGroup }): GroupRow[] {
	const rows = new Map<string, GroupRow>();
	for (const member of group.members) {
		if (rows.has(member.trackId)) continue;
		rows.set(member.trackId, {
			trackId: member.trackId,
			trackType: getTrackTypeForElementType({ elementType: member.elementType }),
			displayIndex: member.displayIndex,
			isAudio: member.trackSection === "audio",
		});
	}
	return [...rows.values()].sort((a, b) => a.displayIndex - b.displayIndex);
}

function clampAudioInsertIndex({
	tracks,
	insertIndex,
}: {
	tracks: SceneTracks;
	insertIndex: number;
}): number {
	const minimumAudioInsertIndex = tracks.overlay.length + 1;
	return Math.max(
		minimumAudioInsertIndex,
		Math.min(insertIndex, minimumAudioInsertIndex + tracks.audio.length),
	);
}

/**
 * Where each clip lands when the dragged one goes to the track at
 * `anchorTargetDisplayIndex`. Clips that share a track keep sharing one; the
 * other tracks of the selection move along to the nearest ones that fit.
 */
function resolveExistingTrackIdsByElementId({
	group,
	tracks,
	anchorTargetDisplayIndex,
}: {
	group: MoveGroup;
	tracks: SceneTracks;
	anchorTargetDisplayIndex: number;
}): Map<string, string> | null {
	const anchorPlacement = getTrackPlacementByDisplayIndex({
		tracks,
		displayIndex: anchorTargetDisplayIndex,
	});
	if (!anchorPlacement) {
		return null;
	}

	const targetBySource = new Map<string, string>();
	if (anchorPlacement.trackId !== group.anchor.trackId) {
		const anchorIsAudio = group.anchor.trackSection === "audio";
		const rows = getRows({ group }).filter((row) => row.isAudio === anchorIsAudio);
		const anchorRowIndex = rows.findIndex((row) => row.trackId === group.anchor.trackId);
		const anchorRow = rows[anchorRowIndex];
		if (!anchorRow || anchorRow.trackType !== anchorPlacement.trackType) {
			return null;
		}

		targetBySource.set(anchorRow.trackId, anchorPlacement.trackId);
		const usedTrackIds = new Set([anchorPlacement.trackId]);
		for (const step of [-1, 1] as const) {
			let boundary = anchorTargetDisplayIndex;
			for (let i = anchorRowIndex + step; i >= 0 && i < rows.length; i += step) {
				const placement = findCompatibleTrackPlacement({
					tracks,
					requiredTrackType: rows[i].trackType,
					startDisplayIndex: boundary + step,
					step,
					usedTrackIds,
				});
				if (!placement) {
					return null;
				}
				targetBySource.set(rows[i].trackId, placement.trackId);
				usedTrackIds.add(placement.trackId);
				boundary = placement.displayIndex;
			}
		}
	}

	return new Map(
		group.members.map((member) => [
			member.elementId,
			targetBySource.get(member.trackId) ?? member.trackId,
		]),
	);
}

function findCompatibleTrackPlacement({
	tracks,
	requiredTrackType,
	startDisplayIndex,
	step,
	usedTrackIds,
}: {
	tracks: SceneTracks;
	requiredTrackType: ReturnType<typeof getTrackTypeForElementType>;
	startDisplayIndex: number;
	step: -1 | 1;
	usedTrackIds: Set<string>;
}) {
	for (
		let displayIndex = startDisplayIndex;
		displayIndex >= 0 &&
		displayIndex < tracks.overlay.length + 1 + tracks.audio.length;
		displayIndex += step
	) {
		const placement = getTrackPlacementByDisplayIndex({
			tracks,
			displayIndex,
		});
		if (!placement) {
			continue;
		}

		if (
			placement.trackType === requiredTrackType &&
			!usedTrackIds.has(placement.trackId) &&
			!getDisplayTracks({ tracks })[displayIndex].locked
		) {
			return placement;
		}
	}

	return null;
}

function clampAnchorStartTime({
	group,
	tracks,
	anchorStartTime,
	targetTrackIdsByElementId,
}: {
	group: MoveGroup;
	tracks: SceneTracks;
	anchorStartTime: MediaTime;
	targetTrackIdsByElementId: Map<string, string>;
}): MediaTime {
	const minimumAnchorStartTime = group.members.reduce(
		(minimumStartTime, member) =>
			member.timeOffset < ZERO_MEDIA_TIME
				? maxMediaTime({
						a: minimumStartTime,
						b: subMediaTime({
							a: ZERO_MEDIA_TIME,
							b: member.timeOffset,
						}),
					})
				: minimumStartTime,
		ZERO_MEDIA_TIME,
	);
	let clampedAnchorStartTime =
		anchorStartTime < minimumAnchorStartTime
			? minimumAnchorStartTime
			: anchorStartTime;

	// The first of the clips that land on the main track.
	const memberOnMainTrack = group.members
		.filter((member) => targetTrackIdsByElementId.get(member.elementId) === tracks.main.id)
		.reduce<(typeof group.members)[number] | null>(
			(first, member) => (!first || member.timeOffset < first.timeOffset ? member : first),
			null,
		);
	if (!memberOnMainTrack) {
		return clampedAnchorStartTime;
	}

	const movingElementIds = new Set(
		group.members.map((member) => member.elementId),
	);
	const requestedMainStartTime = addMediaTime({
		a: clampedAnchorStartTime,
		b: memberOnMainTrack.timeOffset,
	});
	const earliestStationaryMainStartTime = tracks.main.elements
		.filter((element) => !movingElementIds.has(element.id))
		.reduce<MediaTime | null>((earliestStartTime, element) => {
			if (earliestStartTime == null || element.startTime < earliestStartTime) {
				return element.startTime;
			}

			return earliestStartTime;
		}, null);
	if (
		earliestStationaryMainStartTime == null ||
		requestedMainStartTime <= earliestStationaryMainStartTime
	) {
		clampedAnchorStartTime = maxMediaTime({
			a: minimumAnchorStartTime,
			b: subMediaTime({
				a: ZERO_MEDIA_TIME,
				b: memberOnMainTrack.timeOffset,
			}),
		});
	}

	return clampedAnchorStartTime;
}

function canApplyMovesToExistingTracks({
	tracks,
	moves,
	movingElementIds = new Set(moves.map((move) => move.elementId)),
}: {
	tracks: SceneTracks;
	moves: PlannedElementMove[];
	/** Every clip on the move (they leave their places free). */
	movingElementIds?: Set<string>;
}): boolean {
	const sourceElements = new Map(
		getDisplayTracks({ tracks }).flatMap((track) =>
			track.elements.map((element) => [element.id, element] as const),
		),
	);
	const movesByTargetTrackId = new Map<string, PlannedElementMove[]>();
	for (const move of moves) {
		const targetMoves = movesByTargetTrackId.get(move.targetTrackId) ?? [];
		targetMoves.push(move);
		movesByTargetTrackId.set(move.targetTrackId, targetMoves);
	}

	for (const [targetTrackId, targetMoves] of movesByTargetTrackId) {
		const targetPlacement = getTrackPlacementById({
			tracks,
			trackId: targetTrackId,
		});
		if (!targetPlacement) {
			return false;
		}

		const targetTrack = getDisplayTracks({ tracks })[
			targetPlacement.displayIndex
		];
		if (!targetTrack) {
			return false;
		}

		const timeSpans = targetMoves.map((move) => {
			const sourceElement = sourceElements.get(move.elementId);
			return {
				startTime: move.newStartTime,
				duration: sourceElement?.duration ?? ZERO_MEDIA_TIME,
			};
		});
		if (hasOverlappingTimeSpans({ timeSpans })) {
			return false;
		}

		if (
			!canPlaceTimeSpansOnTrack({
				track: {
					elements: targetTrack.elements.filter(
						(element) => !movingElementIds.has(element.id),
					),
				},
				timeSpans,
			})
		) {
			return false;
		}
	}

	return true;
}

function hasOverlappingTimeSpans({
	timeSpans,
}: {
	timeSpans: Array<{ startTime: number; duration: number }>;
}): boolean {
	const sortedSpans = [...timeSpans].sort(
		(leftSpan, rightSpan) => leftSpan.startTime - rightSpan.startTime,
	);

	for (let spanIndex = 1; spanIndex < sortedSpans.length; spanIndex += 1) {
		const previousSpan = sortedSpans[spanIndex - 1];
		const currentSpan = sortedSpans[spanIndex];
		if (
			previousSpan.startTime + previousSpan.duration >
			currentSpan.startTime
		) {
			return true;
		}
	}

	return false;
}
