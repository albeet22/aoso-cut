"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { type PreviewFrames, usePreviewFrames } from "@/preview-art/frames";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import {
	FX_GROUPS,
	FX_LIBRARY,
	type FxDefinition,
	getFxDefinition,
} from "@/fx/definitions";
import { applyClipFx } from "@/fx/engine";
import { effectsFromSet, useUserPresets, type EffectSet } from "@/user-presets/store";
import { usePanelQuery } from "@/search/panel-query";
import { makeMatcher } from "@/search/catalog";
import { effectFamily, toSections } from "@/library/families";
import { LibraryCard, type Stack } from "@/library/components/library-card";
import { LibraryGrid } from "@/library/components/library-grid";
import { LibraryToolbar, NothingFound, useCategory } from "@/library/components/library-toolbar";
import { useEffectsPanel } from "../panel-mode";
import { AppliedFx, type FxTarget, setFx } from "./applied-fx";

const FX_TARGET_TYPES = new Set(["video", "image", "sticker", "text"]);
const MAX_FX_PER_CLIP = 6;

function getTargets(editor: EditorCore): FxTarget[] {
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

function newId() {
	return Math.random().toString(36).slice(2, 10);
}

/** What the effects below are on. */
function TargetName({ targets }: { targets: FxTarget[] }) {
	return (
		<span className="text-muted-foreground truncate text-xs">
			{targets.length > 1 ? `${targets.length} clips selected` : targets[0].element.name}
		</span>
	);
}

export function ClipFxPanel() {
	const editor = useEditor();
	const frames = usePreviewFrames();
	const addEffectSet = useUserPresets((state) => state.addEffectSet);
	const [query, setQuery] = usePanelQuery();
	const targetKey = useEditor((e) =>
		getTargets(e)
			.map(({ element }) => `${element.id}:${JSON.stringify(element.videoFx ?? null)}`)
			.join("|"),
	);
	const targets = useMemo(() => getTargets(editor), [editor, targetKey]);
	const applied = targets[0]?.element.videoFx ?? [];

	const add = (def: FxDefinition) => {
		const live = getTargets(editor);
		if (live.length === 0) {
			toast.error("Select a clip first", {
				description: "Effects apply to the selected video, picture, text or sticker.",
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

	return (
		<div className="flex flex-col gap-4">
			<div className="border-b pb-4">
				{targets.length === 0 ? (
					<p className="text-muted-foreground text-xs">
						Select a video, picture, text or sticker on the timeline, then tap an effect.
						Tap it again to remove it.
					</p>
				) : applied.length === 0 ? (
					<div className="flex min-w-0 flex-col">
						<TargetName targets={targets} />
						<span className="text-sm font-medium">No effects</span>
					</div>
				) : (
					<div className="flex flex-col gap-3">
						<TargetName targets={targets} />
						<AppliedFx targets={targets} />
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

			<FxLibrary
				query={query}
				onQuery={setQuery}
				frames={frames}
				isActive={(def) => applied.some((fx) => fx.type === def.id)}
				onPick={add}
			/>
		</div>
	);
}

/** The effects themselves, for both ways of using them: on a clip, or over the timeline. */
export function FxLibrary({
	query,
	onQuery,
	frames,
	isActive,
	onPick,
}: {
	query: string;
	onQuery: (query: string) => void;
	frames: PreviewFrames | null;
	isActive?: (def: FxDefinition) => boolean;
	onPick: (def: FxDefinition) => void;
}) {
	const searching = query.trim().length > 0;
	const [category, setCategory] = useCategory(searching);
	const startAt = useEffectsPanel((state) => state.startAt);
	useEffect(() => {
		if (!startAt) return;
		setCategory(startAt);
		useEffectsPanel.setState({ startAt: null });
	}, [startAt, setCategory]);
	const sections = useMemo(() => {
		const matches = makeMatcher(query);
		const found = FX_LIBRARY.filter((d) => matches(d.name, d.keywords, d.group));
		return toSections(found, FX_GROUPS, effectFamily);
	}, [query]);

	return (
		<>
			<LibraryToolbar
				query={query}
				onQuery={onQuery}
				placeholder="Search effects"
				categories={FX_GROUPS}
				category={category}
				onCategory={setCategory}
			/>
			{sections
				.filter((section) => category === null || section.key === category)
				.map((section) => (
					<div key={section.key} className="flex flex-col gap-1.5">
						<p className="text-muted-foreground text-xs">{section.title}</p>
						<LibraryGrid items={section.items} familyOf={effectFamily} flat={searching} isActive={isActive}>
							{(def, stack) => (
								<FxCard def={def} frames={frames} isActive={isActive?.(def) ?? false} onPick={() => onPick(def)} stack={stack} />
							)}
						</LibraryGrid>
					</div>
				))}
			{sections.length === 0 && (
				<NothingFound />
			)}
		</>
	);
}

// ---------------------------------------------------------------- previews
function FxCard({
	def,
	frames,
	isActive,
	onPick,
	stack,
}: {
	def: FxDefinition;
	frames: PreviewFrames | null;
	isActive: boolean;
	onPick: () => void;
	stack?: Stack;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const owner = useRef({});
	const [isHovered, setIsHovered] = useState(false);
	const near = useNearViewport(canvasRef);

	const draw = (canvas: HTMLCanvasElement, time: number) => {
		const ctx = canvas.getContext("2d");
		if (!ctx || !frames) return;
		// Drawn at the card's own size: a quarter of the work of 320 × 180.
		const out = applyClipFx({
			owner: owner.current,
			source: frames.a,
			width: canvas.width,
			height: canvas.height,
			fx: [{ id: "preview", type: def.id, amount: def.defaultAmount, enabled: true }],
			time,
			frameKey: `sample:${frames.key}`,
		});
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(out, 0, 0, canvas.width, canvas.height);
	};
	const animating = isHovered && def.animated;
	useQueuedPreview({ canvasRef, key: `fx:${def.id}:${frames?.key}`, enabled: near && !animating && frames !== null, draw: (canvas) => draw(canvas, 0.6) });

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !near || !animating || !frames) return;
		let raf = 0;
		const started = performance.now();
		const loop = (now: number) => {
			draw(canvas, (now - started) / 1000);
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [def, animating, near, frames]);

	return (
		<LibraryCard name={def.name} active={isActive} stack={stack} onPick={onPick} onHover={setIsHovered}>
			<canvas ref={canvasRef} width={160} height={90} className="aspect-video w-full rounded-sm bg-black" />
		</LibraryCard>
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
						<button type="button" onClick={() => onApply(set)} className="hover:bg-accent px-2 py-1 text-xs phone:px-3 phone:py-2" title={`${set.fx.length} effects`}>
							{set.name}
						</button>
						<button
							type="button"
							aria-label={`Remove ${set.name}`}
							onClick={() => remove(set.id)}
							className="text-muted-foreground hover:text-destructive hidden px-1 text-xs group-hover/set:block phone:block phone:px-3 phone:py-2"
						>
							×
						</button>
					</span>
				))}
			</div>
		</div>
	);
}
