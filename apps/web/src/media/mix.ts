// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** The number-crunching half of the export mix: pure and tested. */

/** Gain and speed are worked out once per block and drawn straight in between. */
const BLOCK = 64;

/**
 * Adds a clip's channel to the mix.
 * `sourceTime` maps seconds since the clip started to seconds in `source`.
 */
export function mixChannel({
	output,
	source,
	outputRate,
	sourceRate,
	start,
	duration,
	sourceTime,
	gain,
}: {
	output: Float32Array;
	source: Float32Array;
	outputRate: number;
	sourceRate: number;
	/** Clip start on the timeline and its length, in seconds. */
	start: number;
	duration: number;
	sourceTime: (clipTime: number) => number;
	/** A fixed gain, or one that changes along the clip (seconds since it started). */
	gain: number | ((clipTime: number) => number);
}): void {
	const first = Math.round(start * outputRate);
	const last = Math.min(output.length, Math.round((start + duration) * outputRate));
	const gainAt = typeof gain === "number" ? () => gain : gain;
	let position = sourceTime(0) * sourceRate;
	let level = gainAt(0);
	for (let blockStart = Math.max(0, first); blockStart < last; blockStart += BLOCK) {
		const size = Math.min(BLOCK, last - blockStart);
		const endTime = (blockStart + size - first) / outputRate;
		const nextPosition = sourceTime(endTime) * sourceRate;
		const nextLevel = gainAt(endTime);
		const step = (nextPosition - position) / size;
		const levelStep = (nextLevel - level) / size;
		if (level !== 0 || nextLevel !== 0) {
			for (let i = 0; i < size; i++) {
				const at = position + step * i;
				if (at < 0) continue;
				const lower = Math.floor(at);
				if (lower >= source.length) break;
				const fraction = at - lower;
				const a = source[lower];
				const b = lower + 1 < source.length ? source[lower + 1] : a;
				output[blockStart + i] += (a + (b - a) * fraction) * (level + levelStep * i);
			}
		}
		position = nextPosition;
		level = nextLevel;
	}
}

export interface SourceRange {
	from: number;
	to: number;
}

/**
 * Groups the parts of one file that clips use, so nearby cuts share one
 * decode and far-apart ones don't decode everything in between.
 */
export function clusterRanges<T extends SourceRange>(items: T[], maxGap = 8): Array<SourceRange & { items: T[] }> {
	const clusters: Array<SourceRange & { items: T[] }> = [];
	for (const item of [...items].sort((a, b) => a.from - b.from)) {
		const current = clusters[clusters.length - 1];
		if (current && item.from - current.to <= maxGap) {
			current.to = Math.max(current.to, item.to);
			current.items.push(item);
		} else {
			clusters.push({ from: item.from, to: item.to, items: [item] });
		}
	}
	return clusters;
}
