// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Review copies: a timecode and a watermark laid over the video for the
 * export only (the project doesn't change).
 */
import type { SceneTracks } from "@/timeline";
import { DEFAULTS } from "@/timeline/defaults";
import { buildGraphicElement, buildTextElement } from "@/timeline/element-utils";
import { generateUUID } from "@/utils/id";
import type { MediaTime } from "@/wasm";

export interface ReviewOptions {
	watermark: string;
	timecode: boolean;
}

export function addReviewOverlays(
	tracks: SceneTracks,
	{ review, duration, canvas, fps }: { review: ReviewOptions; duration: number; canvas: { width: number; height: number }; fps: number },
): SceneTracks {
	const overlays: SceneTracks["overlay"] = [];
	const side = Math.min(canvas.width, canvas.height);
	if (review.timecode) {
		const scale = 0.34;
		const shown = side * scale;
		const element = buildGraphicElement({
			definitionId: "timecode",
			name: "Timecode",
			startTime: 0 as MediaTime,
			params: {
				fps,
				"transform.scaleX": scale,
				"transform.scaleY": scale,
				"transform.positionX": 0,
				"transform.positionY": Math.round(canvas.height / 2 - shown * 0.3 - side * 0.02),
			},
		});
		overlays.push({
			id: generateUUID(),
			name: "Review timecode",
			type: "graphic",
			hidden: false,
			elements: [{ ...element, id: generateUUID(), duration: duration as MediaTime }],
		} as unknown as SceneTracks["overlay"][number]);
	}
	if (review.watermark.trim()) {
		const element = buildTextElement({
			raw: {
				...DEFAULTS.text.element,
				name: "Watermark",
				duration: duration as MediaTime,
				params: {
					...DEFAULTS.text.element.params,
					content: review.watermark.trim(),
					fontSize: 9,
					fontWeight: "bold",
					color: "#ffffff",
					textAlign: "center",
					opacity: 0.28,
					"transform.rotate": -18,
				},
			},
			startTime: 0 as MediaTime,
		});
		overlays.push({
			id: generateUUID(),
			name: "Review watermark",
			type: "text",
			hidden: false,
			elements: [{ ...element, id: generateUUID() }],
		} as unknown as SceneTracks["overlay"][number]);
	}
	return overlays.length === 0 ? tracks : { ...tracks, overlay: [...overlays, ...tracks.overlay] };
}
