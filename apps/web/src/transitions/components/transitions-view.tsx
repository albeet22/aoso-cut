"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { type PreviewFrames, usePreviewFrames } from "@/preview-art/frames";
import { drawLayer } from "@/preview-art/layer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import {
	DEFAULT_TRANSITION_DURATION,
	getTransitionDefinition,
	MAX_TRANSITION_DURATION,
	MIN_TRANSITION_DURATION,
	TRANSITION_GROUPS,
	TRANSITIONS,
	type TransitionDefinition,
} from "@/transitions/definitions";
import { behindAt, drawBehind } from "@/transitions/gaps";
import { clampTransitionSeconds, findPreviousAdjacent } from "@/transitions/runtime";
import { usePanelQuery } from "@/search/panel-query";
import { makeMatcher } from "@/search/catalog";
import { toSections, transitionFamily } from "@/library/families";
import { LibraryCard, type Stack } from "@/library/components/library-card";
import { LibraryGrid } from "@/library/components/library-grid";
import { LibraryToolbar, NothingFound, useCategory } from "@/library/components/library-toolbar";

const TRANSITION_TARGET_TYPES = new Set(["video", "image", "sticker", "graphic"]);

type Target = { track: TimelineTrack; element: TimelineElement };

/** Clips the panel acts on: the selection, or the main-track clip under the playhead. */
function getTargets(editor: EditorCore): Target[] {
	const selected = editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.filter(({ element }) => TRANSITION_TARGET_TYPES.has(element.type));
	if (selected.length > 0) {
		return selected;
	}

	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	const time = editor.playback.getCurrentTime();
	const main = scene.tracks.main;
	const under = main.elements.find(
		(element) =>
			time >= element.startTime && time < element.startTime + element.duration,
	);
	if (!under) return [];
	// Prefer the cut nearest the playhead: if we're in the first half of a
	// clip, the transition belongs to this clip's start, otherwise the next one.
	const isLateInClip = time - under.startTime > under.duration / 2;
	if (isLateInClip) {
		const next = main.elements.find(
			(element) => findPreviousAdjacent({ track: main, element })?.id === under.id,
		);
		if (next) return [{ track: main, element: next }];
	}
	return [{ track: main, element: under }];
}

/** Every cut in the scene: each visual clip that starts right where another ends. */
export function getAllCuts(editor: EditorCore): Target[] {
	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	const out: Target[] = [];
	for (const track of [scene.tracks.main, ...scene.tracks.overlay] as TimelineTrack[]) {
		for (const element of track.elements as TimelineElement[]) {
			if (TRANSITION_TARGET_TYPES.has(element.type) && findPreviousAdjacent({ track, element })) {
				out.push({ track, element });
			}
		}
	}
	return out;
}

function applyTransition({
	editor,
	targets,
	type,
	duration,
	pushHistory = true,
}: {
	editor: EditorCore;
	targets: Target[];
	type: string;
	duration: number;
	pushHistory?: boolean;
}) {
	editor.timeline.updateElements({
		pushHistory,
		updates: targets.map(({ track, element }) => ({
			trackId: track.id,
			elementId: element.id,
			patch: { transitionIn: { type, duration: clampTransitionSeconds(duration) } },
		})),
	});
}

function removeTransition({ editor, targets }: { editor: EditorCore; targets: Target[] }) {
	editor.timeline.updateElements({
		updates: targets.map(({ track, element }) => ({
			trackId: track.id,
			elementId: element.id,
			patch: { transitionIn: undefined },
		})),
	});
}

export function TransitionsView() {
	const editor = useEditor();
	const frames = usePreviewFrames();
	const [query, setQuery] = usePanelQuery();
	const dragStartDuration = useRef<number | null>(null);
	// Re-render when selection, playhead or the timeline changes.
	const targetKey = useEditor((e) =>
		getTargets(e)
			.map(
				({ element }) =>
					`${element.id}:${element.transitionIn?.type ?? ""}:${element.transitionIn?.duration ?? ""}`,
			)
			.join("|"),
	);
	const targets = useMemo(() => getTargets(editor), [editor, targetKey]);
	const current = targets[0]?.element.transitionIn ?? null;
	const cutCount = useEditor((e) => getAllCuts(e).length);

	/** Puts this transition, at this length, on every cut (one undo step), like CapCut's "Apply to all". */
	const applyToAll = () => {
		if (!current) return;
		const cuts = getAllCuts(editor);
		if (cuts.length === 0) {
			toast.error("No cuts yet", { description: "Put two clips one after the other first." });
			return;
		}
		applyTransition({ editor, targets: cuts, type: current.type, duration: current.duration });
		toast.success(cuts.length === 1 ? "Applied to 1 cut" : `Applied to ${cuts.length} cuts`, {
			description: `${currentDefinition?.name ?? "The transition"} now plays between every two clips.`,
		});
	};
	const currentDefinition = current ? getTransitionDefinition(current.type) : null;

	const searching = query.trim().length > 0;
	const [category, setCategory] = useCategory(searching);
	const sections = useMemo(() => {
		const matches = makeMatcher(query);
		const found = TRANSITIONS.filter((def) => matches(def.name, def.keywords, def.group));
		return toSections(found, TRANSITION_GROUPS, transitionFamily);
	}, [query]);

	const handlePick = useCallback(
		(definition: TransitionDefinition) => {
			const liveTargets = getTargets(editor);
			if (liveTargets.length === 0) {
				toast.error("Select a clip first", {
					description: "Click a clip on the timeline, then pick a transition.",
				});
				return;
			}
			applyTransition({
				editor,
				targets: liveTargets,
				type: definition.id,
				duration: liveTargets[0].element.transitionIn?.duration ?? DEFAULT_TRANSITION_DURATION,
			});
			const hasPrevious = liveTargets.some(
				({ track, element }) => findPreviousAdjacent({ track, element }) !== null,
			);
			toast.success(`${definition.name} added`, {
				description: hasPrevious
					? "It plays on the cut into the selected clip."
					: "No clip right before it, so it plays in over the background.",
			});
		},
		[editor],
	);

	return (
		<PanelView title="Transitions" contentClassName="flex flex-col gap-4 pb-4">
			<div className="border-b pb-4">
				{targets.length === 0 ? (
					<p className="text-muted-foreground text-xs">
						Select a clip on the timeline. The transition plays on the cut
						between it and the clip before it.
					</p>
				) : (
					<div className="flex flex-col gap-3">
						<div className="flex items-center justify-between gap-2">
							<div className="min-w-0">
								<p className="text-muted-foreground text-xs">
									{targets.length > 1
										? `${targets.length} clips selected`
										: targets[0].element.name}
								</p>
								<p className="truncate text-sm font-medium">
									{currentDefinition ? currentDefinition.name : "No transition"}
								</p>
							</div>
							{current && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => removeTransition({ editor, targets })}
								>
									Remove
								</Button>
							)}
						</div>
						{current && cutCount > 1 && (
							<Button className="h-10 w-full" onClick={applyToAll} data-apply-all="transition">
								{`Apply to all (${cutCount} cuts)`}
							</Button>
						)}
						{current && (
							<div className="flex flex-col gap-1.5">
								<div className="flex items-center justify-between text-xs">
									<span className="text-muted-foreground">Duration</span>
									<span className="tabular-nums">{current.duration.toFixed(1)}s</span>
								</div>
								<Slider
									min={MIN_TRANSITION_DURATION}
									max={MAX_TRANSITION_DURATION}
									step={0.1}
									aria-label="Duration"
									value={[current.duration]}
									onValueChange={(values) => {
										if (dragStartDuration.current === null) {
											dragStartDuration.current = current.duration;
										}
										applyTransition({
											editor,
											targets,
											type: current.type,
											duration: values[0],
											pushHistory: false,
										});
									}}
									onValueCommit={(values) => {
										const start = dragStartDuration.current;
										dragStartDuration.current = null;
										if (start !== null) {
											applyTransition({
												editor,
												targets,
												type: current.type,
												duration: start,
												pushHistory: false,
											});
										}
										applyTransition({
											editor,
											targets,
											type: current.type,
											duration: values[0],
										});
									}}
								/>
							</div>
						)}
					</div>
				)}
			</div>

			<LibraryToolbar
				query={query}
				onQuery={setQuery}
				placeholder="Search transitions"
				categories={TRANSITION_GROUPS}
				category={category}
				onCategory={setCategory}
			/>

			{sections
				.filter((section) => category === null || section.key === category)
				.map((section) => (
					<div key={section.key} className="flex flex-col gap-1.5">
						<p className="text-muted-foreground text-xs">{section.title}</p>
						<LibraryGrid
							items={section.items}
							familyOf={transitionFamily}
							flat={searching}
							isActive={(definition) => current?.type === definition.id}
						>
							{(definition, stack) => (
								<TransitionCard
									definition={definition}
									frames={frames}
									isActive={current?.type === definition.id}
									onPick={handlePick}
									stack={stack}
								/>
							)}
						</LibraryGrid>
					</div>
				))}
			{sections.length === 0 && (
				<NothingFound />
			)}
		</PanelView>
	);
}

/** The moment a still card shows: halfway, or just before a dip hides the picture completely. */
function restPoint(definition: TransitionDefinition): number {
	return /dip|flash/.test(definition.id) ? 0.27 : 0.5;
}

function TransitionCard({
	definition,
	frames,
	isActive,
	onPick,
	stack,
}: {
	definition: TransitionDefinition;
	frames: PreviewFrames | null;
	isActive: boolean;
	onPick: (definition: TransitionDefinition) => void;
	stack?: Stack;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [isHovered, setIsHovered] = useState(false);
	const near = useNearViewport(canvasRef);

	useQueuedPreview({
		canvasRef,
		key: `transition:${definition.id}:${frames?.key}`,
		enabled: near && !isHovered && frames !== null,
		draw: (canvas) => frames && drawTransitionPreview({ canvas, definition, frames, p: restPoint(definition) }),
	});

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !near || !isHovered || !frames) return;
		let frame = 0;
		const started = performance.now();
		const loop = (now: number) => {
			// 0.4s of A, 1s transition, 0.4s of B.
			const cycle = ((now - started) / 1000) % 1.8;
			const p = Math.min(1, Math.max(0, (cycle - 0.4) / 1.0));
			drawTransitionPreview({ canvas, definition, frames, p });
			frame = requestAnimationFrame(loop);
		};
		frame = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(frame);
	}, [definition, isHovered, near, frames]);

	return (
		<LibraryCard name={definition.name} active={isActive} stack={stack} onPick={() => onPick(definition)} onHover={setIsHovered}>
			<canvas ref={canvasRef} width={160} height={90} className="aspect-video w-full rounded-sm bg-black" />
		</LibraryCard>
	);
}

// ---------------------------------------------------------------- preview
function drawTransitionPreview({
	canvas,
	definition,
	frames,
	p,
}: {
	canvas: HTMLCanvasElement;
	definition: TransitionDefinition;
	frames: PreviewFrames;
	p: number;
}) {
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const { width, height } = canvas;
	ctx.clearRect(0, 0, width, height);
	ctx.fillStyle = "#000";
	ctx.fillRect(0, 0, width, height);
	const behind = behindAt(definition, p);
	if (behind > 0) {
		ctx.globalAlpha = behind;
		drawBehind(ctx, { source: frames.a, width, height }, width, height);
		ctx.globalAlpha = 1;
	}
	drawLayer({ ctx, picture: frames.a, frame: definition.outgoing(p), width, height });
	drawLayer({ ctx, picture: frames.b, frame: definition.incoming(p), width, height });
}
