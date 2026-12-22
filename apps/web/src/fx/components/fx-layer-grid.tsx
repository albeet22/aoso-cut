"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import { buildEffectElement } from "@/timeline/element-utils";
import { mediaTimeFromSeconds } from "@/wasm";
import type { FxDefinition } from "@/fx/definitions";
import { FX_LAYER_PREFIX } from "@/fx/layers";
import { usePreviewFrames } from "@/preview-art/frames";
import { FxLibrary } from "./clip-fx-panel";
import { usePanelQuery } from "@/search/panel-query";

const DEFAULT_EFFECT_SECONDS = 3;

/**
 * Effects as timeline clips (the CapCut way): tapping one drops a 3-second
 * effect clip at the playhead on an effect track. Drag its edges to change
 * how long it lasts; it applies to everything below it.
 */
export function FxLayerGrid() {
	const editor = useEditor();
	const frames = usePreviewFrames();
	const [query, setQuery] = usePanelQuery();

	const add = (def: FxDefinition) => {
		const startTime = editor.playback.getCurrentTime();
		const element = buildEffectElement({
			effectType: `${FX_LAYER_PREFIX}${def.id}`,
			startTime,
			duration: mediaTimeFromSeconds({ seconds: DEFAULT_EFFECT_SECONDS }),
		});
		editor.timeline.insertElement({
			placement: { mode: "auto", trackType: "effect" },
			element,
		});
		toast.success(`${def.name} added to the timeline`, {
			description: "Drag its edges on the effect track to set how long it lasts.",
		});
	};

	return (
		<div className="flex flex-col gap-4">
			<p className="text-muted-foreground text-xs">Tap an effect to add it at the playhead.</p>
			<FxLibrary query={query} onQuery={setQuery} frames={frames} onPick={add} />
		</div>
	);
}
