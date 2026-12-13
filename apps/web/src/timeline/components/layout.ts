import type { TrackType } from "@/timeline";

export const TIMELINE_TRACK_HEIGHTS_PX: Record<TrackType, number> = {
	video: 65,
	text: 25,
	audio: 50,
	graphic: 25,
	effect: 25,
} as const;

export const KEYFRAME_LANE_HEIGHT_PX = 20;
export const KEYFRAME_DIAMOND_SIZE_PX = 14;
export const EXPANDED_GROUP_HEADER_HEIGHT_PX = 18;

export const TIMELINE_TRACK_GAP_PX = 6;
export const TIMELINE_TRACK_LABELS_COLUMN_WIDTH_PX = 112;
/** Narrower on phones, so more of the clips fit on the screen. */
export const PHONE_TRACK_LABELS_COLUMN_WIDTH_PX = 72;

/** The track labels column's width on this screen (call it in the browser). */
export function trackLabelsColumnWidth(): number {
	if (typeof window === "undefined") return TIMELINE_TRACK_LABELS_COLUMN_WIDTH_PX;
	return window.matchMedia?.("(max-width: 820px)").matches ? PHONE_TRACK_LABELS_COLUMN_WIDTH_PX : TIMELINE_TRACK_LABELS_COLUMN_WIDTH_PX;
}
export const TIMELINE_RULER_HEIGHT_PX = 22;
export const TIMELINE_BOOKMARK_ROW_HEIGHT_PX = 16;
export const TIMELINE_SCROLLBAR_SIZE_PX = 12;
export const TIMELINE_CONTENT_TOP_PADDING_PX = 2;
