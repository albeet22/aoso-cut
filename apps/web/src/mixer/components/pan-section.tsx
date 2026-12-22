// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { Slider } from "@/components/ui/slider";
import { TracksSnapshotCommand } from "@/commands/timeline";
import { useEditor } from "@/editor/use-editor";
import type { AudioElement, SceneTracks, VideoElement } from "@/timeline";
import { updateElementInSceneTracks } from "@/timeline/track-element-update";

/** "C", "L 40", "R 100". */
export function panLabel(pan: number): string {
	const n = Math.round(Math.abs(pan) * 100);
	if (n === 0) return "C";
	return `${pan < 0 ? "L" : "R"} ${n}`;
}

/** A centre-detented pan slider: -100 .. 100, snaps to the middle near zero. */
export function PanSlider({
	value,
	onChange,
	onCommit,
	label = "Pan",
}: {
	value: number;
	onChange: (pan: number) => void;
	onCommit?: (pan: number) => void;
	label?: string;
}) {
	const snap = (v: number) => (Math.abs(v) < 4 ? 0 : v / 100);
	return (
		<div className="flex items-center gap-2" dir="ltr">
			<span className="text-muted-foreground w-3 text-xs">L</span>
			<Slider
				value={[Math.round(value * 100)]}
				min={-100}
				max={100}
				step={1}
				origin={0}
				aria-label={label}
				onValueChange={([v]) => onChange(snap(v))}
				onValueCommit={([v]) => onCommit?.(snap(v))}
				onDoubleClick={() => {
					onChange(0);
					onCommit?.(0);
				}}
			/>
			<span className="text-muted-foreground w-3 text-xs">R</span>
			<span className="w-12 text-end text-xs tabular-nums">{panLabel(value)}</span>
		</div>
	);
}

/** Audio tab: where the clip sits between the left and right speakers. */
export function ClipPanSection({ element, trackId }: { element: AudioElement | VideoElement; trackId: string }) {
	const editor = useEditor();
	const before = useRef<SceneTracks | null>(null);
	const pan = element.pan ?? 0;

	const set = (value: number) => {
		const tracks = editor.scenes.getActiveScene().tracks;
		if (!before.current) before.current = tracks;
		editor.timeline.updateTracks(
			updateElementInSceneTracks({ tracks, trackId, elementId: element.id, update: (e) => ({ ...e, pan: value }) }),
		);
	};
	const commit = (value: number) => {
		const start = before.current ?? editor.scenes.getActiveScene().tracks;
		before.current = null;
		const after = updateElementInSceneTracks({
			tracks: editor.scenes.getActiveScene().tracks,
			trackId,
			elementId: element.id,
			update: (e) => ({ ...e, pan: value }),
		});
		const command = new TracksSnapshotCommand({ before: start, after });
		command.label = "Pan";
		editor.command.execute({ command });
	};

	return (
		<Section collapsible sectionKey={`${element.id}:pan`}>
			<SectionHeader>
				<SectionTitle>Left / right</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-2">
					<PanSlider value={pan} onChange={set} onCommit={commit} />
					<p className="text-muted-foreground text-xs">Double-click the slider to centre it.</p>
				</div>
			</SectionContent>
		</Section>
	);
}
