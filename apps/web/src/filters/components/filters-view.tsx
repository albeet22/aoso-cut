"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import {
	buildCssFilter,
	DEFAULT_ADJUST,
	DEFAULT_COLOR_FILTER,
	isFilterActive,
	type ClipColorFilter,
	type ColorAdjust,
} from "@/filters/definitions";
import { LiveDeepSetting } from "@/components/editor/panels/properties/components/deep-setting";
import { filterPath } from "@/timeline/deep-settings";
import { filmLeader } from "@/preview-art/frames";
import { makeMatcher } from "@/search/catalog";
import { usePanelQuery } from "@/search/panel-query";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cardOfFilter, FILTER_GROUPS, FILTER_LIBRARY } from "@/filters/library";
import { filterFamily, toSections } from "@/library/families";
import { LibraryCard, type Stack } from "@/library/components/library-card";
import { LibraryGrid } from "@/library/components/library-grid";
import { LibraryToolbar, NothingFound, useCategory } from "@/library/components/library-toolbar";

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

/** Every video and picture in the scene. */
function allClips(editor: EditorCore): Target[] {
	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	return ([scene.tracks.main, ...scene.tracks.overlay] as TimelineTrack[]).flatMap((track) =>
		(track.elements as TimelineElement[])
			.filter((element) => FILTER_TARGET_TYPES.has(element.type))
			.map((element) => ({ track, element })),
	);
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
	{ key: "fade", label: "Faded look", min: 0, max: 100 },
];

/** Stands in for clips without a thumbnail. */
let leaderUrl: string | null = null;
function sampleImage(): string {
	leaderUrl ??= filmLeader(3).toDataURL("image/png");
	return leaderUrl;
}

export function FiltersView() {
	const editor = useEditor();
	const [mode, setMode] = useState<"filters" | "adjust">("filters");
	const [query, setQuery] = usePanelQuery();
	const searching = query.trim().length > 0;
	const [category, setCategory] = useCategory(searching);
	const sections = useMemo(() => {
		const matches = makeMatcher(query);
		const title = new Map(FILTER_GROUPS.map((group) => [group.key, group.title]));
		return toSections(
			FILTER_LIBRARY.filter((choice) => matches(choice.name, title.get(choice.group))),
			FILTER_GROUPS,
			filterFamily,
		);
	}, [query]);
	const clipCount = useEditor((e) => allClips(e).length);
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
		if (!first || !("mediaId" in first)) return sampleImage();
		const asset = mediaAssets.find((m) => m.id === first.mediaId);
		return asset?.thumbnailUrl ?? (asset?.type === "image" ? asset.url : undefined) ?? sampleImage();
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

	/** Gives every video and picture these colours. One undo step. */
	const applyToAll = () => {
		const all = allClips(editor);
		editor.timeline.updateElements({
			updates: all.map(({ track, element }) => ({
				trackId: track.id,
				elementId: element.id,
				patch: { colorFilter: filter },
			})),
		});
		toast.success(`Applied to ${all.length} clips`);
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
				origin={min < 0 ? 0 : undefined}
				aria-label={label}
				value={[value]}
				onValueChange={(values) => {
					beginDrag();
					write((current) => apply(current, values[0]), false);
				}}
				onValueCommit={(values) => commitDrag((current) => apply(current, values[0]))}
			/>
		</div>
	);

	const card = cardOfFilter(filter.preset);
	// Only a clip on its own has keyframes to show.
	const alone = targets.length === 1 ? targets[0] : null;

	return (
		<PanelView title="Filters & adjust" contentClassName="flex flex-col gap-4 pb-4">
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

			<Tabs value={searching ? "filters" : mode} onValueChange={(v) => setMode(v as "filters" | "adjust")} variant="underline">
				<TabsList aria-label="Filters & adjust">
					<TabsTrigger value="filters">Filters</TabsTrigger>
					<TabsTrigger value="adjust">Adjust</TabsTrigger>
				</TabsList>
			</Tabs>

			{isFilterActive(filter) && clipCount > 1 && (
				<Button className="h-10 w-full" onClick={applyToAll} data-apply-all="filter">
					{`Apply to all clips (${clipCount})`}
				</Button>
			)}

			{mode === "adjust" && !searching ? (
				<div className="flex flex-col gap-3">
					{ADJUSTMENTS.map((adj) =>
						alone ? (
							<LiveDeepSetting key={adj.key} element={alone.element} trackId={alone.track.id} path={filterPath(adj.key)} />
						) : sliderRow({
							label: adj.label,
							value: filter.adjust[adj.key],
							min: adj.min,
							max: adj.max,
							apply: (c, v) => ({ ...c, adjust: { ...c.adjust, [adj.key]: v } }),
						}),
					)}
				</div>
			) : (
				<>
					{filter.preset && alone && (
						<LiveDeepSetting element={alone.element} trackId={alone.track.id} path={filterPath("intensity")} />
					)}
					{filter.preset &&
						!alone &&
						sliderRow({
							label: "Filter strength",
							value: filter.intensity,
							min: 0,
							max: 100,
							apply: (c, v) => ({ ...c, intensity: v }),
						})}
					<LibraryToolbar
						query={query}
						onQuery={setQuery}
						placeholder="Search filters"
						categories={FILTER_GROUPS}
						category={category}
						onCategory={setCategory}
					/>
					{sections
						.filter((section) => category === null || section.key === category)
						.map((section, i) => (
							<div key={section.key} className="flex flex-col gap-1.5">
								<p className="text-muted-foreground text-xs">{section.title}</p>
								<LibraryGrid
									items={section.items}
									familyOf={filterFamily}
									flat={searching}
									min={84}
									isActive={(choice) => choice.id === card}
									lead={
										i === 0 &&
										!searching && (
											<FilterCard
												name="None"
												image={thumbnail}
												css=""
												active={!filter.preset}
												onPick={() => write((c) => ({ ...c, preset: null }), true)}
											/>
										)
									}
								>
									{(choice, stack) => (
										<FilterCard
											name={choice.name}
											image={thumbnail}
											css={buildCssFilter({ preset: choice.id, intensity: choice.strength, adjust: DEFAULT_ADJUST })}
											active={choice.id === card}
											onPick={() => write((c) => ({ ...c, preset: choice.id, intensity: choice.strength }), true)}
											stack={stack}
										/>
									)}
								</LibraryGrid>
							</div>
						))}
					{sections.length === 0 && (
						<NothingFound />
					)}
				</>
			)}
		</PanelView>
	);
}

function FilterCard({
	name,
	image,
	css,
	active,
	onPick,
	stack,
}: {
	name: string;
	image: string;
	css: string;
	active: boolean;
	onPick: () => void;
	stack?: Stack;
}) {
	return (
		<LibraryCard name={name} active={active} stack={stack} onPick={onPick}>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				src={image}
				alt=""
				loading="lazy"
				decoding="async"
				className="aspect-video w-full rounded-sm bg-black object-cover"
				style={{ filter: css || undefined }}
			/>
		</LibraryCard>
	);
}
