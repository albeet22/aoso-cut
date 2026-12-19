"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import { cn } from "@/utils/ui";
import {
	DEFAULT_TRANSITION_DURATION,
	getTransitionDefinition,
	MAX_TRANSITION_DURATION,
	MIN_TRANSITION_DURATION,
	TRANSITION_GROUPS,
	TRANSITIONS,
	type TransitionDefinition,
	type TransitionFrame,
} from "@/transitions/definitions";
import { clampTransitionSeconds, findPreviousAdjacent } from "@/transitions/runtime";
import { usePanelQuery } from "@/search/panel-query";
import { makeMatcher } from "@/search/catalog";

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

	const filtered = useMemo(() => {
		const matches = makeMatcher(query);
		return TRANSITIONS.filter((def) => matches(def.name, def.keywords, def.group));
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
			<div className="bg-muted/40 rounded-md border p-3">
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

			<input
				value={query}
				onChange={(event) => setQuery(event.target.value)}
				placeholder="Search transitions..."
				className="bg-muted/60 h-8 rounded-md border px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
			/>

			{TRANSITION_GROUPS.map((group) => {
				const items = filtered.filter((def) => def.group === group.key);
				if (items.length === 0) return null;
				return (
					<div key={group.key} className="flex flex-col gap-2">
						<p className="text-muted-foreground text-xs">{group.title}</p>
						<div
							className="grid gap-2"
							style={{ gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))" }}
						>
							{items.map((definition) => (
								<TransitionCard
									key={definition.id}
									definition={definition}
									isActive={current?.type === definition.id}
									onPick={handlePick}
								/>
							))}
						</div>
					</div>
				);
			})}
			{filtered.length === 0 && (
				<p className="text-muted-foreground py-6 text-center text-sm">
					No transitions match "{query}".
				</p>
			)}
		</PanelView>
	);
}

function TransitionCard({
	definition,
	isActive,
	onPick,
}: {
	definition: TransitionDefinition;
	isActive: boolean;
	onPick: (definition: TransitionDefinition) => void;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [isHovered, setIsHovered] = useState(false);
	const near = useNearViewport(canvasRef);

	useQueuedPreview({
		canvasRef,
		key: `transition:${definition.id}`,
		enabled: near && !isHovered,
		draw: (canvas) => drawTransitionPreview({ canvas, definition, p: 0.5 }),
	});

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !near || !isHovered) return;
		let frame = 0;
		const started = performance.now();
		const loop = (now: number) => {
			// 0.4s of A, 1s transition, 0.4s of B.
			const cycle = ((now - started) / 1000) % 1.8;
			const p = Math.min(1, Math.max(0, (cycle - 0.4) / 1.0));
			drawTransitionPreview({ canvas, definition, p });
			frame = requestAnimationFrame(loop);
		};
		frame = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(frame);
	}, [definition, isHovered, near]);

	return (
		<button
			type="button"
			onClick={() => onPick(definition)}
			onMouseEnter={() => setIsHovered(true)}
			onMouseLeave={() => setIsHovered(false)}
			className={cn(
				"group flex flex-col gap-1 rounded-md p-1 text-left transition-colors hover:bg-accent",
				isActive && "bg-primary/10 ring-1 ring-primary",
			)}
			title={definition.name}
		>
			<canvas
				ref={canvasRef}
				width={160}
				height={90}
				className="aspect-video w-full rounded-sm bg-black"
			/>
			<span className="truncate px-0.5 text-[11px]">{definition.name}</span>
		</button>
	);
}

// ---------------------------------------------------------------- preview
const previewSlides = new Map<string, HTMLCanvasElement>();

function getSlide(label: "A" | "B", width: number, height: number): HTMLCanvasElement {
	const key = `${label}:${width}x${height}`;
	const cached = previewSlides.get(key);
	if (cached) return cached;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const g = ctx.createLinearGradient(0, 0, width, height);
		if (label === "A") {
			g.addColorStop(0, "#2f6bff");
			g.addColorStop(1, "#7a3cff");
		} else {
			g.addColorStop(0, "#ff7a1a");
			g.addColorStop(1, "#ffd23f");
		}
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, width, height);
		ctx.fillStyle = "rgba(255,255,255,0.9)";
		ctx.font = `bold ${Math.round(height * 0.5)}px sans-serif`;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(label, width / 2, height / 2 + height * 0.03);
	}
	previewSlides.set(key, canvas);
	return canvas;
}

function drawLayer({
	ctx,
	slide,
	frame,
	width,
	height,
}: {
	ctx: CanvasRenderingContext2D;
	slide: HTMLCanvasElement;
	frame: TransitionFrame;
	width: number;
	height: number;
}) {
	const opacity = frame.opacity ?? 1;
	if (opacity <= 0.001) return;

	const layer = document.createElement("canvas");
	layer.width = width;
	layer.height = height;
	const lctx = layer.getContext("2d");
	if (!lctx) return;

	const scale = frame.scale ?? 1;
	const blur = Math.max(frame.blurX ?? 0, frame.blurY ?? 0) * (width / 1920) * 2;
	lctx.save();
	if (blur > 0.2) lctx.filter = `blur(${blur.toFixed(1)}px)`;
	lctx.translate(width / 2 + (frame.dx ?? 0) * width, height / 2 + (frame.dy ?? 0) * height);
	lctx.rotate(((frame.rotate ?? 0) * Math.PI) / 180);
	lctx.scale(scale * (frame.scaleX ?? 1), scale * (frame.scaleY ?? 1));
	lctx.drawImage(slide, -width / 2, -height / 2, width, height);
	if (frame.overlay && frame.overlay.opacity > 0) {
		lctx.globalAlpha = Math.min(1, frame.overlay.opacity);
		lctx.fillStyle = frame.overlay.color;
		lctx.fillRect(-width / 2, -height / 2, width, height);
	}
	lctx.restore();

	if (frame.mask) {
		const maskCanvas = document.createElement("canvas");
		maskCanvas.width = width;
		maskCanvas.height = height;
		const mctx = maskCanvas.getContext("2d");
		if (mctx) {
			frame.mask.draw(mctx, width, height);
			lctx.globalCompositeOperation = "destination-in";
			lctx.drawImage(maskCanvas, 0, 0);
			lctx.globalCompositeOperation = "source-over";
		}
	}

	ctx.globalAlpha = opacity;
	ctx.drawImage(layer, 0, 0);
	ctx.globalAlpha = 1;
}

function drawTransitionPreview({
	canvas,
	definition,
	p,
}: {
	canvas: HTMLCanvasElement;
	definition: TransitionDefinition;
	p: number;
}) {
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const { width, height } = canvas;
	ctx.clearRect(0, 0, width, height);
	ctx.fillStyle = "#000";
	ctx.fillRect(0, 0, width, height);
	drawLayer({ ctx, slide: getSlide("A", width, height), frame: definition.outgoing(p), width, height });
	drawLayer({ ctx, slide: getSlide("B", width, height), frame: definition.incoming(p), width, height });
}
