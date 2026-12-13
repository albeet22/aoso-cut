"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import { cn } from "@/utils/ui";
import {
	type ClipFx,
	FX_DEFINITIONS,
	FX_GROUPS,
	type FxDefinition,
	getFxDefinition,
} from "@/fx/definitions";
import { applyClipFx } from "@/fx/engine";
import { effectsFromSet, useUserPresets, type EffectSet } from "@/user-presets/store";

const FX_TARGET_TYPES = new Set(["video", "image", "sticker"]);
const MAX_FX_PER_CLIP = 6;

type Target = { track: TimelineTrack; element: TimelineElement };

function getTargets(editor: EditorCore): Target[] {
	const selected = editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.filter(({ element }) => FX_TARGET_TYPES.has(element.type));
	if (selected.length > 0) return selected;
	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene) return [];
	const time = editor.playback.getCurrentTime();
	const main = scene.tracks.main;
	const under = main.elements.find(
		(element) =>
			FX_TARGET_TYPES.has(element.type) &&
			time >= element.startTime &&
			time < element.startTime + element.duration,
	);
	return under ? [{ track: main, element: under }] : [];
}

function setFx({
	editor,
	targets,
	update,
	pushHistory = true,
}: {
	editor: EditorCore;
	targets: Target[];
	update: (current: ClipFx[]) => ClipFx[];
	pushHistory?: boolean;
}) {
	editor.timeline.updateElements({
		pushHistory,
		updates: targets.map(({ track, element }) => {
			const next = update(element.videoFx ?? []);
			return {
				trackId: track.id,
				elementId: element.id,
				patch: { videoFx: next.length ? next : undefined },
			};
		}),
	});
}

function newId() {
	return Math.random().toString(36).slice(2, 10);
}

export function ClipFxPanel() {
	const editor = useEditor();
	const addEffectSet = useUserPresets((state) => state.addEffectSet);
	const [query, setQuery] = useState("");
	const dragStart = useRef<Map<string, number>>(new Map());
	const targetKey = useEditor((e) =>
		getTargets(e)
			.map(({ element }) => `${element.id}:${JSON.stringify(element.videoFx ?? null)}`)
			.join("|"),
	);
	const targets = useMemo(() => getTargets(editor), [editor, targetKey]);
	const applied = targets[0]?.element.videoFx ?? [];

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return FX_DEFINITIONS;
		return FX_DEFINITIONS.filter(
			(d) => d.name.toLowerCase().includes(q) || d.keywords.some((k) => k.includes(q)),
		);
	}, [query]);

	const add = (def: FxDefinition) => {
		const live = getTargets(editor);
		if (live.length === 0) {
			toast.error("Select a clip first", {
				description: "Effects apply to the selected video, image or sticker.",
			});
			return;
		}
		const current = live[0].element.videoFx ?? [];
		if (current.some((fx) => fx.type === def.id)) {
			setFx({ editor, targets: live, update: (list) => list.filter((fx) => fx.type !== def.id) });
			toast(`${def.name} removed`);
			return;
		}
		if (current.length >= MAX_FX_PER_CLIP) {
			toast.error(`Up to ${MAX_FX_PER_CLIP} effects per clip`);
			return;
		}
		setFx({
			editor,
			targets: live,
			update: (list) => [
				...list.filter((fx) => fx.type !== def.id),
				{ id: newId(), type: def.id, amount: def.defaultAmount, enabled: true },
			],
		});
		toast.success(`${def.name} added`);
	};

	const patchOne = (id: string, patch: Partial<ClipFx>, pushHistory = true) =>
		setFx({
			editor,
			targets,
			pushHistory,
			update: (list) => list.map((fx) => (fx.id === id ? { ...fx, ...patch } : fx)),
		});

	return (
		<div className="flex flex-col gap-4">
			<div className="bg-muted/40 rounded-md border p-3">
				{targets.length === 0 ? (
					<p className="text-muted-foreground text-xs">
						Select a video, image or sticker on the timeline, then tap an effect.
						Tap it again to remove it.
					</p>
				) : applied.length === 0 ? (
					<p className="text-muted-foreground text-xs">
						No effects on <span className="text-foreground">{targets[0].element.name}</span> yet.
					</p>
				) : (
					<div className="flex flex-col gap-3">
						<p className="text-muted-foreground text-xs">
							On {targets.length > 1 ? `${targets.length} clips` : targets[0].element.name}
						</p>
						{applied.map((fx) => {
							const def = getFxDefinition(fx.type);
							if (!def) return null;
							return (
								<div key={fx.id} className="flex flex-col gap-1.5">
									<div className="flex items-center justify-between gap-2 text-xs">
										<div className="flex items-center gap-2">
											<Switch
												checked={fx.enabled}
												onCheckedChange={(checked) => patchOne(fx.id, { enabled: checked })}
											/>
											<span className="font-medium">{def.name}</span>
										</div>
										<div className="flex items-center gap-2">
											<span className="tabular-nums text-muted-foreground">
												{Math.round(fx.amount * 100)}
											</span>
											<Button
												variant="text"
												size="sm"
												className="h-auto p-0 text-xs text-muted-foreground"
												onClick={() =>
													setFx({ editor, targets, update: (list) => list.filter((x) => x.id !== fx.id) })
												}
											>
												Remove
											</Button>
										</div>
									</div>
									<Slider
										min={0}
										max={1}
										step={0.01}
										value={[fx.amount]}
										onValueChange={(values) => {
											if (!dragStart.current.has(fx.id)) dragStart.current.set(fx.id, fx.amount);
											patchOne(fx.id, { amount: values[0] }, false);
										}}
										onValueCommit={(values) => {
											const start = dragStart.current.get(fx.id);
											dragStart.current.delete(fx.id);
											if (start !== undefined) patchOne(fx.id, { amount: start }, false);
											patchOne(fx.id, { amount: values[0] });
										}}
									/>
								</div>
							);
						})}
					</div>
				)}
			</div>

			<EffectSets
				canSave={applied.length > 0}
				onSave={() => {
					const names = applied.map((fx) => getFxDefinition(fx.type)?.name ?? fx.type);
					addEffectSet({ name: names.slice(0, 3).join(" + "), fx: applied.map(({ id: _id, ...fx }) => fx) });
					toast.success("Effect set saved", { description: "Use it on any clip from My effect sets." });
				}}
				onApply={(set) => {
					const live = getTargets(editor);
					if (live.length === 0) {
						toast.error("Select a clip first");
						return;
					}
					setFx({ editor, targets: live, update: () => effectsFromSet(set, newId) });
					toast.success(`${set.name} applied`);
				}}
			/>

			<input
				value={query}
				onChange={(event) => setQuery(event.target.value)}
				placeholder="Search effects..."
				className="bg-muted/60 h-8 rounded-md border px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
			/>

			{FX_GROUPS.map((group) => {
				const items = filtered.filter((d) => d.group === group.key);
				if (items.length === 0) return null;
				return (
					<div key={group.key} className="flex flex-col gap-2">
						<p className="text-muted-foreground text-xs">{group.title}</p>
						<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))" }}>
							{items.map((def) => (
								<FxCard
									key={def.id}
									def={def}
									isActive={applied.some((fx) => fx.type === def.id)}
									onPick={() => add(def)}
								/>
							))}
						</div>
					</div>
				);
			})}
			{filtered.length === 0 && (
				<p className="text-muted-foreground py-6 text-center text-sm">No effects match "{query}".</p>
			)}
		</div>
	);
}

// ---------------------------------------------------------------- previews
let sampleImage: HTMLCanvasElement | null = null;

function getSample(): HTMLCanvasElement {
	if (sampleImage) return sampleImage;
	const c = document.createElement("canvas");
	c.width = 320;
	c.height = 180;
	const ctx = c.getContext("2d");
	if (ctx) {
		const sky = ctx.createLinearGradient(0, 0, 0, 180);
		sky.addColorStop(0, "#3b6fd8");
		sky.addColorStop(0.6, "#f29a6b");
		sky.addColorStop(1, "#f7c873");
		ctx.fillStyle = sky;
		ctx.fillRect(0, 0, 320, 180);
		ctx.fillStyle = "#fff4c2";
		ctx.beginPath();
		ctx.arc(230, 100, 26, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = "#2c2346";
		ctx.beginPath();
		ctx.moveTo(0, 180);
		ctx.lineTo(0, 120);
		ctx.lineTo(70, 70);
		ctx.lineTo(130, 115);
		ctx.lineTo(190, 80);
		ctx.lineTo(320, 140);
		ctx.lineTo(320, 180);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = "#463a6b";
		ctx.fillRect(0, 150, 320, 30);
	}
	sampleImage = c;
	return c;
}

export function FxCard({ def, isActive, onPick }: { def: FxDefinition; isActive: boolean; onPick: () => void }) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const owner = useRef({});
	const [isHovered, setIsHovered] = useState(false);
	const near = useNearViewport(canvasRef);

	const draw = (canvas: HTMLCanvasElement, time: number) => {
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		// Drawn at the card's own size: a quarter of the work of 320 × 180.
		const out = applyClipFx({
			owner: owner.current,
			source: getSample(),
			width: canvas.width,
			height: canvas.height,
			fx: [{ id: "preview", type: def.id, amount: def.defaultAmount, enabled: true }],
			time,
			frameKey: "sample",
		});
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(out, 0, 0, canvas.width, canvas.height);
	};
	const animating = isHovered && def.animated;
	useQueuedPreview({ canvasRef, key: `fx:${def.id}`, enabled: near && !animating, draw: (canvas) => draw(canvas, 0.6) });

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !near || !animating) return;
		let raf = 0;
		const started = performance.now();
		const loop = (now: number) => {
			draw(canvas, (now - started) / 1000);
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [def, animating, near]);

	return (
		<button
			type="button"
			onClick={onPick}
			onMouseEnter={() => setIsHovered(true)}
			onMouseLeave={() => setIsHovered(false)}
			className={cn(
				"flex flex-col gap-1 rounded-md p-1 text-left transition-colors hover:bg-accent",
				isActive && "bg-primary/10 ring-1 ring-primary",
			)}
			title={def.name}
		>
			<canvas ref={canvasRef} width={160} height={90} className="aspect-video w-full rounded-sm bg-black" />
			<span className="truncate px-0.5 text-[11px]">{def.name}</span>
		</button>
	);
}

function EffectSets({
	canSave,
	onSave,
	onApply,
}: {
	canSave: boolean;
	onSave: () => void;
	onApply: (set: EffectSet) => void;
}) {
	const sets = useUserPresets((state) => state.effectSets);
	const remove = useUserPresets((state) => state.remove);
	if (sets.length === 0 && !canSave) return null;
	return (
		<div className="flex flex-col gap-2" data-effect-sets>
			<div className="flex items-center justify-between gap-2">
				<p className="text-muted-foreground text-xs">My effect sets</p>
				{canSave && (
					<Button size="sm" variant="outline" onClick={onSave}>
						Save these effects
					</Button>
				)}
			</div>
			<div className="flex flex-wrap gap-1.5">
				{sets.map((set) => (
					<span key={set.id} className="group/set flex items-center rounded-md border">
						<button type="button" onClick={() => onApply(set)} className="hover:bg-accent px-2 py-1 text-xs" title={`${set.fx.length} effects`}>
							{set.name}
						</button>
						<button
							type="button"
							aria-label={`Remove ${set.name}`}
							onClick={() => remove(set.id)}
							className="text-muted-foreground hover:text-destructive hidden px-1 text-xs group-hover/set:block"
						>
							×
						</button>
					</span>
				))}
			</div>
		</div>
	);
}
