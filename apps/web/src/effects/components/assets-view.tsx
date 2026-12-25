"use client";

import { useEffect, useRef, useCallback } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CAMERA } from "@/stage/camera";
import { CameraPanel } from "@/stage/components/camera-panel";
import { ClipFxPanel } from "@/fx/components/clip-fx-panel";
import { FxLayerGrid } from "@/fx/components/fx-layer-grid";
import { type EffectsMode, useEffectsPanel } from "@/fx/panel-mode";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { effectsRegistry, EFFECT_TARGET_ELEMENT_TYPES } from "@/effects";
import { effectPreviewService } from "@/services/renderer/effect-preview";
import { useGlobalSearch } from "@/search/search-store";
import { usePreviewFrames } from "@/preview-art/frames";
import { useEditor } from "@/editor/use-editor";
import { buildEffectElement } from "@/timeline/element-utils";
import type { EffectDefinition } from "@/effects/types";

export function EffectsView() {
	const effects = effectsRegistry.getAll().filter((effect) => !effect.type.startsWith("fx-") && effect.type !== CAMERA);
	const mode = useEffectsPanel((state) => state.mode);
	const searching = useGlobalSearch((q) => q.query.trim().length > 0);
	useEffect(() => {
		// The blur tab has nothing to search.
		if (searching && useEffectsPanel.getState().mode === "layer") useEffectsPanel.setState({ mode: "timeline" });
	}, [searching]);

	return (
		<PanelView title="Effects" contentClassName="flex flex-col gap-4 pb-4">
			<Tabs value={mode} onValueChange={(mode) => useEffectsPanel.setState({ mode: mode as EffectsMode })} variant="underline">
				<TabsList aria-label="Effect type">
					<TabsTrigger value="timeline">Effects</TabsTrigger>
					<TabsTrigger value="clip">Whole clip</TabsTrigger>
					<TabsTrigger value="camera">Camera</TabsTrigger>
					<TabsTrigger value="layer">Blur</TabsTrigger>
				</TabsList>
			</Tabs>
			{mode === "timeline" ? (
				<FxLayerGrid />
			) : mode === "clip" ? (
				<ClipFxPanel />
			) : mode === "camera" ? (
				<CameraPanel />
			) : (
				<div className="flex flex-col gap-3">
					<p className="text-muted-foreground text-xs">
						Layers sit on their own track and affect everything below them.
					</p>
					<EffectsGrid effects={effects} />
				</div>
			)}
		</PanelView>
	);
}

function EffectsGrid({ effects }: { effects: EffectDefinition[] }) {
	const picture = usePreviewFrames()?.a ?? null;
	return (
		<div
			className="grid gap-2"
			style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}
		>
			{effects.map((effect) => (
				<EffectItem key={effect.type} effect={effect} picture={picture} />
			))}
		</div>
	);
}

function EffectPreviewCanvas({ effectType, picture }: { effectType: string; picture: HTMLCanvasElement | null }) {
	const canvasRef = useRef<HTMLCanvasElement>(null);


	useEffect(() => {
		if (!canvasRef.current || !picture) return;
		effectPreviewService.setPicture(picture);
		effectPreviewService.renderPreview({
			effectType,
			params: {},
			targetCanvas: canvasRef.current,
		});
	}, [effectType, picture]);

	return <canvas ref={canvasRef} className="size-full" />;
}

function EffectItem({ effect, picture }: { effect: EffectDefinition; picture: HTMLCanvasElement | null }) {
	const editor = useEditor();

	const handleAddToTimeline = useCallback(() => {
		const currentTime = editor.playback.getCurrentTime();
		const element = buildEffectElement({
			effectType: effect.type,
			startTime: currentTime,
		});

		editor.timeline.insertElement({
			placement: { mode: "auto", trackType: "effect" },
			element,
		});
	}, [editor, effect.type]);

	const preview = <EffectPreviewCanvas effectType={effect.type} picture={picture} />;

	return (
		<DraggableItem
				addOnClick
			name={effect.name}
			preview={preview}
			dragData={{
				id: effect.type,
				name: effect.name,
				type: "effect",
				effectType: effect.type,
				targetElementTypes: EFFECT_TARGET_ELEMENT_TYPES,
			}}
			onAddToTimeline={handleAddToTimeline}
			aspectRatio={1}
			isRounded
			variant="card"
			containerClassName="w-full"
		/>
	);
}
