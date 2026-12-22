// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Multi-camera editing (pure, tested): the angle switches you make while
 * watching become a "Multicam" track of cut-up copies of the angles, laid
 * over the originals (which are hidden, so nothing is lost).
 */
import type { SceneTracks, TimelineElement, VideoElement, VideoTrack } from "@/timeline";
import { splitElementAt } from "@/smart-cut/ranges";

export interface AngleCut {
	/** Timeline time (ticks) of the switch. */
	time: number;
	/** Index into the angles list. */
	angle: number;
}

export interface ProgramSegment {
	start: number;
	end: number;
	angle: number;
}

/** Ordered, non-empty segments covering [start, end) from a list of switches. */
export function programSegments(cuts: AngleCut[], range: { start: number; end: number }, firstAngle = 0): ProgramSegment[] {
	const sorted = cuts
		.filter((c) => c.time >= range.start && c.time < range.end)
		.sort((a, b) => a.time - b.time);
	// A later switch at the same moment replaces an earlier one.
	const unique: AngleCut[] = [];
	for (const cut of sorted) {
		if (unique.length > 0 && unique[unique.length - 1].time === cut.time) unique[unique.length - 1] = cut;
		else unique.push(cut);
	}
	if (unique.length === 0 || unique[0].time > range.start) unique.unshift({ time: range.start, angle: firstAngle });
	const segments: ProgramSegment[] = [];
	unique.forEach((cut, i) => {
		const end = i + 1 < unique.length ? unique[i + 1].time : range.end;
		if (end <= cut.time) return;
		const last = segments[segments.length - 1];
		if (last && last.angle === cut.angle) last.end = end;
		else segments.push({ start: cut.time, end, angle: cut.angle });
	});
	return segments;
}

/** A copy of `element` showing only [start, end) of the timeline. */
export function trimmedCopy(element: VideoElement, start: number, end: number, id: string): VideoElement | null {
	const { transitionIn: _in, ...rest } = element;
	// Cut with the same maths as Split, so a clip with changed speed stays in sync.
	let piece = rest as VideoElement;
	if (end <= piece.startTime || start >= piece.startTime + piece.duration) return null;
	const afterStart = splitElementAt(piece, start);
	if (afterStart) piece = afterStart[1];
	const beforeEnd = splitElementAt(piece, end);
	if (beforeEnd) piece = beforeEnd[0];
	return {
		...piece,
		id,
		// The program carries pictures; sound stays with the originals.
		isSourceAudioEnabled: false,
		hidden: false,
	};
}

export function findAngles(tracks: SceneTracks, ids: string[]): VideoElement[] {
	const all = [tracks.main, ...tracks.overlay].flatMap((t) => t.elements as TimelineElement[]);
	return ids
		.map((id) => all.find((e) => e.id === id))
		.filter((e): e is VideoElement => !!e && e.type === "video");
}

export function angleRange(angles: VideoElement[]): { start: number; end: number } {
	return {
		start: Math.min(...angles.map((a) => a.startTime)),
		end: Math.max(...angles.map((a) => a.startTime + a.duration)),
	};
}

export function buildMulticamTracks({
	tracks,
	angleIds,
	cuts,
	soundFrom,
	newId,
}: {
	tracks: SceneTracks;
	angleIds: string[];
	cuts: AngleCut[];
	/** Index of the angle whose sound plays; null keeps every angle's sound. */
	soundFrom: number | null;
	newId: () => string;
}): SceneTracks {
	const angles = findAngles(tracks, angleIds);
	if (angles.length < 2) throw new Error("Pick at least two video clips");
	const range = angleRange(angles);
	const program: VideoElement[] = [];
	for (const segment of programSegments(cuts, range)) {
		const angle = angles[segment.angle];
		if (!angle) continue;
		const copy = trimmedCopy(angle, segment.start, segment.end, newId());
		if (copy) program.push(copy);
	}
	const angleIndex = new Map(angles.map((a, i) => [a.id, i]));
	const updateTrack = <T extends { elements: unknown[] }>(track: T): T => ({
		...track,
		elements: (track.elements as TimelineElement[]).map((element) => {
			const index = angleIndex.get(element.id);
			if (index === undefined) return element;
			return {
				...element,
				hidden: true,
				...(soundFrom !== null && { isSourceAudioEnabled: index === soundFrom }),
			};
		}),
	});
	const programTrack: VideoTrack = {
		id: newId(),
		name: "Multicam",
		type: "video",
		elements: program,
		muted: false,
		hidden: false,
	};
	return {
		...tracks,
		main: updateTrack(tracks.main),
		overlay: [programTrack, ...tracks.overlay.map(updateTrack)],
	};
}
