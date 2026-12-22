"use client";
// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI


import { useMemo } from "react";
import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import { buildEffectElement } from "@/timeline/element-utils";
import { mediaTimeFromSeconds } from "@/wasm";
import { FX_DEFINITIONS, FX_GROUPS, type FxDefinition } from "@/fx/definitions";
import { FX_LAYER_PREFIX } from "@/fx/layers";
import { usePreviewFrames } from "@/preview-art/frames";
import { FxCard } from "./clip-fx-panel";
import { usePanelQuery } from "@/search/panel-query";
import { makeMatcher } from "@/search/catalog";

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

	const filtered = useMemo(() => {
		const matches = makeMatcher(query);
		return FX_DEFINITIONS.filter((d) => matches(d.name, d.keywords, d.group));
	}, [query]);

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
			<input
				value={query}
				onChange={(event) => setQuery(event.target.value)}
				placeholder="Search effects"
				className="bg-input border-border/60 focus:border-foreground/50 h-9 rounded-md border px-3 text-sm outline-none"
			/>
			{FX_GROUPS.map((group) => {
				const items = filtered.filter((d) => d.group === group.key);
				if (items.length === 0) return null;
				return (
					<div key={group.key} className="flex flex-col gap-2">
						<p className="text-muted-foreground text-xs">{group.title}</p>
						<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))" }}>
							{items.map((def) => (
								<FxCard key={def.id} def={def} frames={frames} isActive={false} onPick={() => add(def)} />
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
