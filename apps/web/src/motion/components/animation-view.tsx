"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import type { TransitionFrame } from "@/transitions/definitions";
import { cn } from "@/utils/ui";
import {
	type ClipMotion,
	DEFAULT_LOOP_SPEED,
	DEFAULT_MOTION_DURATION,
	MAX_MOTION_DURATION,
	MIN_MOTION_DURATION,
	type MotionKind,
	type MotionPreset,
	presetsOfKind,
	getMotionPreset,
} from "@/motion/definitions";
import { clampMotionSeconds } from "@/motion/runtime";
import { usePreviewFrames } from "@/preview-art/frames";
import { drawTurned } from "@/preview-art/layer";
import { isTurned } from "@/transitions/apply";
import { useGlobalSearch } from "@/search/search-store";
import { makeMatcher } from "@/search/catalog";
import { SearchFilterBanner } from "@/search/search-everything";

const MOTION_TARGET_TYPES = new Set(["video", "image", "sticker", "graphic", "text"]);
const KIND_LABELS: Record<MotionKind, string> = { in: "In", out: "Out", loop: "Loop" };
const NO_MOTION: Record<MotionKind, string> = { in: "No entrance", out: "No exit", loop: "No loop" };

type Target = { track: TimelineTrack; element: TimelineElement };

function getTargets(editor: EditorCore): Target[] {
	const selected = editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.filter(({ element }) => MOTION_TARGET_TYPES.has(element.type));
	if (selected.length > 0) return selected;

	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	const time = editor.playback.getCurrentTime();
	const main = scene.tracks.main;
	const under = main.elements.find(
		(element) =>
			MOTION_TARGET_TYPES.has(element.type) &&
			time >= element.startTime &&
			time < element.startTime + element.duration,
	);
	return under ? [{ track: main, element: under }] : [];
}

/** Items that "Apply to all" treats as alike: clips, texts, or stickers. */
export type MotionFamily = "clips" | "texts" | "stickers";
export function motionFamily(type: string): MotionFamily {
	if (type === "text") return "texts";
	if (type === "sticker" || type === "graphic") return "stickers";
	return "clips";
}

/** Every item in the scene of one family. */
export function getFamily(editor: EditorCore, family: MotionFamily): Target[] {
	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	const out: Target[] = [];
	for (const track of [scene.tracks.main, ...scene.tracks.overlay] as TimelineTrack[]) {
		for (const element of track.elements as TimelineElement[]) {
			if (MOTION_TARGET_TYPES.has(element.type) && motionFamily(element.type) === family) out.push({ track, element });
		}
	}
	return out;
}

const FAMILY_WORDS: Record<MotionFamily, [string, string]> = {
	clips: ["clip", "clips"],
	texts: ["text", "texts"],
	stickers: ["sticker", "stickers"],
};

function updateMotion({
	editor,
	targets,
	kind,
	slot,
	pushHistory = true,
}: {
	editor: EditorCore;
	targets: Target[];
	kind: MotionKind;
	slot: ClipMotion[MotionKind] | undefined;
	pushHistory?: boolean;
}) {
	editor.timeline.updateElements({
		pushHistory,
		updates: targets.map(({ track, element }) => {
			const next: ClipMotion = { ...(element.motion ?? {}) };
			if (slot) next[kind] = slot;
			else delete next[kind];
			const isEmpty = !next.in && !next.out && !next.loop;
			return {
				trackId: track.id,
				elementId: element.id,
				patch: { motion: isEmpty ? undefined : next },
			};
		}),
	});
}

export function AnimationView() {
	const editor = useEditor();
	const picture = usePreviewFrames()?.a ?? null;
	const [kind, setKind] = useState<MotionKind>("in");
	const dragStart = useRef<number | null>(null);

	const targetKey = useEditor((e) =>
		getTargets(e)
			.map(({ element }) => `${element.id}:${JSON.stringify(element.motion ?? null)}`)
			.join("|"),
	);
	const targets = useMemo(() => getTargets(editor), [editor, targetKey]);
	const slot = targets[0]?.element.motion?.[kind];
	const currentPreset = getMotionPreset(slot?.type);
	const query = useGlobalSearch((q) => q.query);
	const searching = query.trim().length > 0;
	const presets = useMemo(() => {
		const matches = makeMatcher(query);
		return presetsOfKind(kind).filter((p) => matches(p.name, p.keywords));
	}, [kind, query]);
	// Searching: show the kind (In, Out, Loop) that has matches.
	useEffect(() => {
		if (!searching) return;
		const matches = makeMatcher(query);
		const hits = (k: MotionKind) => presetsOfKind(k).filter((p) => matches(p.name, p.keywords)).length;
		if (hits(kind) === 0) {
			const best = (Object.keys(KIND_LABELS) as MotionKind[]).find((k) => hits(k) > 0);
			if (best) setKind(best);
		}
	}, [searching, query, kind]);

	const isLoop = kind === "loop";
	const value = isLoop
		? (slot?.speed ?? DEFAULT_LOOP_SPEED)
		: clampMotionSeconds(slot?.duration);

	const pick = (preset: MotionPreset | null) => {
		const live = getTargets(editor);
		if (live.length === 0) {
			toast.error("Select a clip first", {
				description: "Click a clip or text on the timeline, then pick an animation.",
			});
			return;
		}
		if (!preset) {
			updateMotion({ editor, targets: live, kind, slot: undefined });
			return;
		}
		const existing = live[0].element.motion?.[kind];
		updateMotion({
			editor,
			targets: live,
			kind,
			slot: isLoop
				? { type: preset.id, speed: existing?.speed ?? DEFAULT_LOOP_SPEED }
				: { type: preset.id, duration: existing?.duration ?? DEFAULT_MOTION_DURATION },
		});
	};

	const family = targets[0] ? motionFamily(targets[0].element.type) : null;
	const familyCount = useEditor((e) => {
		const first = getTargets(e)[0];
		return first ? getFamily(e, motionFamily(first.element.type)).length : 0;
	});

	/** Gives every clip (or text, or sticker) this animation, like CapCut's "Apply to all". One undo step. */
	const applyToAll = () => {
		if (!slot || !family) return;
		const all = getFamily(editor, family);
		updateMotion({ editor, targets: all, kind, slot });
		const [one, many] = FAMILY_WORDS[family];
		toast.success(all.length === 1 ? `Applied to 1 ${one}` : `Applied to ${all.length} ${many}`, {
			description: `${KIND_LABELS[kind]}: ${currentPreset?.name ?? ""}`,
		});
	};

	const setValue = (next: number, pushHistory: boolean) => {
		if (!slot) return;
		updateMotion({
			editor,
			targets,
			kind,
			slot: isLoop ? { ...slot, speed: next } : { ...slot, duration: next },
			pushHistory,
		});
	};

	return (
		<PanelView title="Animation" contentClassName="flex flex-col gap-4 pb-4">
			<Tabs value={kind} onValueChange={(v) => setKind(v as MotionKind)} variant="underline">
				<TabsList aria-label="Animation type">
					{(Object.keys(KIND_LABELS) as MotionKind[]).map((k) => (
						<TabsTrigger key={k} value={k}>
							{KIND_LABELS[k]}
						</TabsTrigger>
					))}
				</TabsList>
			</Tabs>

			<div className="border-b pb-4">
				{targets.length === 0 ? (
					<p className="text-muted-foreground text-xs">
						Select a clip, sticker or text on the timeline, then pick an
						animation below.
					</p>
				) : (
					<div className="flex flex-col gap-3">
						<div className="min-w-0">
							<p className="text-muted-foreground text-xs">
								{targets.length > 1
									? `${targets.length} items selected`
									: targets[0].element.name}
							</p>
							<p className="truncate text-sm font-medium">
								{currentPreset
									? `${KIND_LABELS[kind]}: ${currentPreset.name}`
									: NO_MOTION[kind]}
							</p>
						</div>
						{slot && family && familyCount > 1 && (
							<Button className="h-10 w-full" onClick={applyToAll} data-apply-all="animation">
								{`Apply to all ${FAMILY_WORDS[family][1]} (${familyCount})`}
							</Button>
						)}
						{slot && (
							<div className="flex flex-col gap-1.5">
								<div className="flex items-center justify-between text-xs">
									<span className="text-muted-foreground">{isLoop ? "Speed" : "Duration"}</span>
									<span className="tabular-nums">
										{isLoop ? `${value.toFixed(1)}x` : `${value.toFixed(1)}s`}
									</span>
								</div>
								<Slider
									min={isLoop ? 0.2 : MIN_MOTION_DURATION}
									max={isLoop ? 4 : MAX_MOTION_DURATION}
									step={0.1}
									aria-label={isLoop ? "Speed" : "Duration"}
									value={[value]}
									onValueChange={(values) => {
										if (dragStart.current === null) dragStart.current = value;
										setValue(values[0], false);
									}}
									onValueCommit={(values) => {
										const start = dragStart.current;
										dragStart.current = null;
										if (start !== null) setValue(start, false);
										setValue(values[0], true);
									}}
								/>
							</div>
						)}
					</div>
				)}
			</div>

			{searching && <SearchFilterBanner count={presets.length} />}
			<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))" }}>
				{!searching && <NoneCard isActive={!slot} onPick={() => pick(null)} />}
				{presets.map((preset) => (
					<MotionCard
						key={preset.id}
						preset={preset}
						picture={picture}
						isActive={slot?.type === preset.id}
						onPick={() => pick(preset)}
					/>
				))}
			</div>
		</PanelView>
	);
}

function NoneCard({ isActive, onPick }: { isActive: boolean; onPick: () => void }) {
	return (
		<button
			type="button"
			onClick={onPick}
			className={cn(
				"flex flex-col gap-1 rounded-md p-1 text-start transition-colors hover:bg-accent",
				isActive && "bg-accent ring-foreground ring-1",
			)}
		>
			<div className="bg-muted text-muted-foreground flex aspect-video w-full items-center justify-center rounded-sm">
				<svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
					<path d="M4 20 20 4" />
				</svg>
			</div>
			<span className="truncate px-0.5 text-[11px]">None</span>
		</button>
	);
}

function MotionCard({
	preset,
	picture,
	isActive,
	onPick,
}: {
	preset: MotionPreset;
	picture: HTMLCanvasElement | null;
	isActive: boolean;
	onPick: () => void;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [isHovered, setIsHovered] = useState(false);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !picture) return;
		const restFrame = (): TransitionFrame =>
			preset.kind === "in" ? preset.frame(0.55, 0, 1) : preset.kind === "out" ? preset.frame(0.45, 0, 1) : preset.frame(0, 0.4, 1);
		if (!isHovered) {
			drawPreview({ canvas, frame: restFrame(), picture });
			return;
		}
		let raf = 0;
		const started = performance.now();
		const loop = (now: number) => {
			const elapsed = (now - started) / 1000;
			let frame: TransitionFrame;
			if (preset.kind === "loop") {
				frame = preset.frame(0, elapsed, 1);
			} else {
				// 0.8s animation, then a short hold.
				const p = Math.min(1, (elapsed % 1.4) / 0.8);
				frame = preset.frame(p, elapsed, 1);
			}
			drawPreview({ canvas, frame, picture });
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	}, [preset, isHovered, picture]);

	return (
		<button
			type="button"
			onClick={onPick}
			onMouseEnter={() => setIsHovered(true)}
			onMouseLeave={() => setIsHovered(false)}
			className={cn(
				"flex flex-col gap-1 rounded-md p-1 text-start transition-colors hover:bg-accent",
				isActive && "bg-accent ring-foreground ring-1",
			)}
			title={preset.name}
		>
			<canvas ref={canvasRef} width={160} height={90} className="aspect-video w-full rounded-sm bg-[#131313]" />
			<span className="truncate px-0.5 text-[11px]">{preset.name}</span>
		</button>
	);
}

function drawPreview({ canvas, frame, picture }: { canvas: HTMLCanvasElement; frame: TransitionFrame; picture: HTMLCanvasElement }) {
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const { width: w, height: h } = canvas;
	ctx.clearRect(0, 0, w, h);
	ctx.fillStyle = "#131313";
	ctx.fillRect(0, 0, w, h);

	const opacity = frame.opacity ?? 1;
	if (opacity <= 0.001) return;
	const layer = document.createElement("canvas");
	layer.width = w;
	layer.height = h;
	const l = layer.getContext("2d");
	if (!l) return;
	const blur = Math.max(frame.blurX ?? 0, frame.blurY ?? 0) * (w / 1920) * 3;
	if (blur > 0.2) l.filter = `blur(${blur.toFixed(1)}px)`;
	// The person's own clip, smaller than the screen so its path can be seen.
	const cw = w * 0.56;
	const ch = h * 0.56;
	if (isTurned(frame)) {
		drawTurned({ ctx: l, picture, frame, width: w, height: h, size: { width: cw, height: ch } });
	} else {
		l.translate(w / 2 + (frame.dx ?? 0) * w, h / 2 + (frame.dy ?? 0) * h);
		l.rotate(((frame.rotate ?? 0) * Math.PI) / 180);
		const s = frame.scale ?? 1;
		l.scale(s * (frame.scaleX ?? 1), s * (frame.scaleY ?? 1));
		l.drawImage(picture, -cw / 2, -ch / 2, cw, ch);
	}
	l.setTransform(1, 0, 0, 1, 0, 0);
	l.filter = "none";
	if (frame.mask) {
		const m = document.createElement("canvas");
		m.width = w;
		m.height = h;
		const mctx = m.getContext("2d");
		if (mctx) {
			frame.mask.draw(mctx, w, h);
			l.globalCompositeOperation = "destination-in";
			l.drawImage(m, 0, 0);
		}
	}
	ctx.globalAlpha = opacity;
	ctx.drawImage(layer, 0, 0);
	ctx.globalAlpha = 1;
}
