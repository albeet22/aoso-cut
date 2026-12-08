// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Results of motion analysis, stored on a video clip. Times are source seconds. */

export interface StabilizeData {
	/** "light" | "medium" | "strong": how much camera movement is smoothed. */
	strength: StabilizeStrength;
	times: number[];
	/** Correction per sample as a fraction of the frame width / height. */
	dx: number[];
	dy: number[];
	/** Zoom that hides the moving edges. */
	zoom: number;
}

export type StabilizeStrength = "light" | "medium" | "strong";

export interface TrackingData {
	times: number[];
	/** Object centre per sample, 0..1 of the frame. */
	x: number[];
	y: number[];
	/** Size of the tracked area, fraction of the frame width. */
	box: number;
}
