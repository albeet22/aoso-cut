import type { TrackType } from "@/timeline";
import {
	KEYFRAME_LANE_HEIGHT_PX,
	TIMELINE_TRACK_GAP_PX,
	TIMELINE_TRACK_HEIGHTS_PX,
} from "./layout";

export type TrackHeightPreset = "small" | "normal" | "large";

const HEIGHT_FACTOR: Record<TrackHeightPreset, number> = { small: 0.6, normal: 1, large: 1.6 };

export function getTrackHeight({ type, height }: { type: TrackType; height?: TrackHeightPreset }): number {
	return Math.round(TIMELINE_TRACK_HEIGHTS_PX[type] * HEIGHT_FACTOR[height ?? "normal"]);
}

export function getExpandedTrackHeight({
	type,
	height,
	expandedLaneCount,
}: {
	type: TrackType;
	height?: TrackHeightPreset;
	expandedLaneCount: number;
}): number {
	return (
		getTrackHeight({ type, height }) +
		expandedLaneCount * KEYFRAME_LANE_HEIGHT_PX
	);
}

export function getCumulativeHeightBefore({
	tracks,
	trackIndex,
	getExtraHeight,
}: {
	tracks: Array<{ type: TrackType; height?: TrackHeightPreset }>;
	trackIndex: number;
	getExtraHeight?: (trackIndex: number) => number;
}): number {
	return tracks
		.slice(0, trackIndex)
		.reduce(
			(sum, track, i) =>
				sum +
				getTrackHeight({ type: track.type, height: track.height }) +
				(getExtraHeight?.(i) ?? 0) +
				TIMELINE_TRACK_GAP_PX,
			0,
		);
}

export function getTotalTracksHeight({
	tracks,
	getExtraHeight,
}: {
	tracks: Array<{ type: TrackType; height?: TrackHeightPreset }>;
	getExtraHeight?: (trackIndex: number) => number;
}): number {
	const tracksHeight = tracks.reduce(
		(sum, track, i) =>
			sum + getTrackHeight({ type: track.type, height: track.height }) + (getExtraHeight?.(i) ?? 0),
		0,
	);
	const gapsHeight = Math.max(0, tracks.length - 1) * TIMELINE_TRACK_GAP_PX;
	return tracksHeight + gapsHeight;
}
