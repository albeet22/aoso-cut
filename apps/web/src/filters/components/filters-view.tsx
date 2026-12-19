"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useMemo, useRef } from "react";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import { cn } from "@/utils/ui";
import {
	buildCssFilter,
	DEFAULT_ADJUST,
	DEFAULT_COLOR_FILTER,
	FILTER_PRESETS,
	type ClipColorFilter,
	type ColorAdjust,
} from "@/filters/definitions";
import { useGlobalSearch } from "@/search/search-store";
import { makeMatcher } from "@/search/catalog";
import { SearchFilterBanner } from "@/search/search-everything";

type Target = { track: TimelineTrack; element: TimelineElement };

const FILTER_TARGET_TYPES = new Set(["video", "image"]);

function getTargets(editor: EditorCore): Target[] {
	const selected = editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.filter(({ element }) => FILTER_TARGET_TYPES.has(element.type));
	if (selected.length > 0) return selected;

	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	const time = editor.playback.getCurrentTime();
	const main = scene.tracks.main;
	const under = main.elements.find(
		(element) => time >= element.startTime && time < element.startTime + element.duration,
	);
	return under ? [{ track: main, element: under }] : [];
}

function readFilter(element: TimelineElement | undefined): ClipColorFilter {
	const filter = element?.colorFilter;
	return {
		...DEFAULT_COLOR_FILTER,
		...filter,
		adjust: { ...DEFAULT_ADJUST, ...filter?.adjust },
	};
}

const ADJUSTMENTS: Array<{ key: keyof ColorAdjust; label: string; min: number; max: number }> = [
	{ key: "brightness", label: "Brightness", min: -100, max: 100 },
	{ key: "contrast", label: "Contrast", min: -100, max: 100 },
	{ key: "saturation", label: "Saturation", min: -100, max: 100 },
	{ key: "warmth", label: "Warmth", min: -100, max: 100 },
	{ key: "hue", label: "Hue", min: -180, max: 180 },
	{ key: "fade", label: "Fade", min: 0, max: 100 },
];

/** A sample picture for clips without a thumbnail. */
const SAMPLE_IMAGE =
	"data:image/svg+xml;utf8," +
	encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5aa9ff"/><stop offset="1" stop-color="#ffd2a1"/></linearGradient></defs><rect width="160" height="90" fill="url(#s)"/><circle cx="118" cy="30" r="13" fill="#ffe37a"/><path d="M0 70 L40 42 L70 62 L105 38 L160 72 L160 90 L0 90Z" fill="#2f8f5b"/><path d="M0 80 L50 62 L95 78 L160 66 L160 90 L0 90Z" fill="#1f6b45"/></svg>`,
	);

export function FiltersView() {
	const editor = useEditor();
	const query = useGlobalSearch((q) => q.query);
	const matchesFilter = makeMatcher(query);
	const filterHits = FILTER_PRESETS.filter((p) => matchesFilter(p.name)).length;
	const targetKey = useEditor((e) =>
		getTargets(e)
			.map(({ element }) => `${element.id}:${JSON.stringify(element.colorFilter ?? null)}`)
			.join("|"),
	);
	const targets = useMemo(() => getTargets(editor), [editor, targetKey]);
	const mediaAssets = useEditor((e) => e.media.getAssets());
	const first = targets[0]?.element;
	const filter = readFilter(first);
	const thumbnail = useMemo(() => {
		if (!first || !("mediaId" in first)) return SAMPLE_IMAGE;
		const asset = mediaAssets.find((m) => m.id === first.mediaId);
		return asset?.thumbnailUrl ?? (asset?.type === "image" ? asset.url : undefined) ?? SAMPLE_IMAGE;
	}, [first, mediaAssets]);

	// Values at the start of a slider drag, so the drag becomes one undo step.
	const dragOrigin = useRef<Map<string, ClipColorFilter | undefined> | null>(null);

	const write = (next: (current: ClipColorFilter) => ClipColorFilter, pushHistory: boolean) => {
		const live = getTargets(editor);
		if (live.length === 0) return;
		editor.timeline.updateElements({
			pushHistory,
			updates: live.map(({ track, element }) => ({
				trackId: track.id,
				elementId: element.id,
				patch: { colorFilter: next(readFilter(element)) },
			})),
		});
	};

	const beginDrag = () => {
		if (dragOrigin.current) return;
		dragOrigin.current = new Map(
			getTargets(editor).map(({ element }) => [element.id, element.colorFilter]),
		);
	};

	const commitDrag = (next: (current: ClipColorFilter) => ClipColorFilter) => {
		const origin = dragOrigin.current;
		dragOrigin.current = null;
		const live = getTargets(editor);
		if (origin) {
			// Restore the starting values silently, then apply once with history.
			editor.timeline.updateElements({
				pushHistory: false,
				updates: live.map(({ track, element }) => ({
					trackId: track.id,
					elementId: element.id,
					patch: { colorFilter: origin.get(element.id) },
				})),
			});
		}
		write(next, true);
	};

	if (targets.length === 0) {
		return (
			<PanelView title="Filters & adjust">
				<p className="text-muted-foreground p-1 text-sm">
					Select a video or image clip on the timeline to change its colours.
				</p>
			</PanelView>
		);
	}

	const sliderRow = ({
		label,
		value,
		min,
		max,
		apply,
	}: {
		label: string;
		value: number;
		min: number;
		max: number;
		apply: (current: ClipColorFilter, v: number) => ClipColorFilter;
	}) => (
		<div key={label} className="flex flex-col gap-1.5">
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span className="tabular-nums">{Math.round(value)}</span>
			</div>
			<Slider
				min={min}
				max={max}
				step={1}
				value={[value]}
				onValueChange={(values) => {
					beginDrag();
					write((current) => apply(current, values[0]), false);
				}}
				onValueCommit={(values) => commitDrag((current) => apply(current, values[0]))}
			/>
		</div>
	);

	return (
		<PanelView title="Filters & adjust" contentClassName="flex flex-col gap-5 pb-4">
			<div className="flex items-center justify-between gap-2">
				<p className="text-muted-foreground truncate text-xs">
					{targets.length > 1 ? `${targets.length} clips selected` : first?.name}
				</p>
				<Button
					variant="outline"
					size="sm"
					disabled={!first?.colorFilter}
					onClick={() => write(() => DEFAULT_COLOR_FILTER, true)}
				>
					Reset
				</Button>
			</div>

			<div className="flex flex-col gap-2">
				<SearchFilterBanner count={filterHits} />
				<p className="text-muted-foreground text-xs">Filters</p>
				<div
					className="grid gap-2"
					style={{ gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))" }}
				>
					<FilterCard
						name="None"
						image={thumbnail}
						css=""
						active={!filter.preset}
						onClick={() => write((c) => ({ ...c, preset: null }), true)}
					/>
					{FILTER_PRESETS.filter((preset) => matchesFilter(preset.name)).map((preset) => (
						<FilterCard
							key={preset.id}
							name={preset.name}
							image={thumbnail}
							css={buildCssFilter({ preset: preset.id, intensity: 100, adjust: DEFAULT_ADJUST })}
							active={filter.preset === preset.id}
							onClick={() => write((c) => ({ ...c, preset: preset.id }), true)}
						/>
					))}
				</div>
				{filter.preset &&
					sliderRow({
						label: "Filter strength",
						value: filter.intensity,
						min: 0,
						max: 100,
						apply: (c, v) => ({ ...c, intensity: v }),
					})}
			</div>

			<div className="flex flex-col gap-3">
				<p className="text-muted-foreground text-xs">Adjust</p>
				{ADJUSTMENTS.map((adj) =>
					sliderRow({
						label: adj.label,
						value: filter.adjust[adj.key],
						min: adj.min,
						max: adj.max,
						apply: (c, v) => ({ ...c, adjust: { ...c.adjust, [adj.key]: v } }),
					}),
				)}
			</div>
		</PanelView>
	);
}

function FilterCard({
	name,
	image,
	css,
	active,
	onClick,
}: {
	name: string;
	image: string;
	css: string;
	active: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			title={name}
			// Offscreen tiles are skipped by the browser until scrolled to.
			style={{ contentVisibility: "auto", containIntrinsicSize: "auto 72px" }}
			className={cn(
				"flex flex-col gap-1 rounded-md p-1 text-left transition-colors hover:bg-accent",
				active && "bg-primary/10 ring-1 ring-primary",
			)}
		>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				src={image}
				alt=""
				loading="lazy"
				decoding="async"
				className="aspect-video w-full rounded-sm bg-black object-cover"
				style={{ filter: css || undefined }}
			/>
			<span className="truncate px-0.5 text-[11px]">{name}</span>
		</button>
	);
}
