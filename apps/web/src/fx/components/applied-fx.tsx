// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import { LiveDeepSetting } from "@/components/editor/panels/properties/components/deep-setting";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import { fxPath, withoutMovesOf } from "@/timeline/deep-settings";
import { type ClipFx, getFxDefinition } from "../definitions";

export type FxTarget = { track: TimelineTrack; element: TimelineElement };

/** Changes the effects of these clips, as one step of the history. */
export function setFx({
	editor,
	targets,
	update,
	pushHistory = true,
}: {
	editor: EditorCore;
	targets: FxTarget[];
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

/** Takes an effect away, with the keyframes of its strength. */
function removeFx({ editor, targets, id }: { editor: EditorCore; targets: FxTarget[]; id: string }) {
	editor.timeline.updateElements({
		updates: targets.map(({ track, element }) => {
			const rest = (element.videoFx ?? []).filter((fx) => fx.id !== id);
			return {
				trackId: track.id,
				elementId: element.id,
				patch: { videoFx: rest.length > 0 ? rest : undefined, animations: withoutMovesOf(element.animations, "fx", id) },
			};
		}),
	});
}

/** The effects on a clip: switch each off and on, set its strength, take it away. */
export function AppliedFx({ targets }: { targets: FxTarget[] }) {
	const editor = useEditor();
	const dragStart = useRef<Map<string, number>>(new Map());
	const applied = targets[0]?.element.videoFx ?? [];
	// Only a clip on its own has keyframes to show.
	const alone = targets.length === 1 ? targets[0] : null;

	const patchOne = (id: string, patch: Partial<ClipFx>, pushHistory = true) =>
		setFx({
			editor,
			targets,
			pushHistory,
			update: (list) => list.map((fx) => (fx.id === id ? { ...fx, ...patch } : fx)),
		});

	return (
		<div className="flex flex-col gap-3" data-applied-fx>
			{applied.map((fx) => {
				const def = getFxDefinition(fx.type);
				if (!def) return null;
				return (
					<div key={fx.id} className="flex flex-col gap-1.5">
						<div className="flex items-center justify-between gap-2 text-xs">
							<div className="flex items-center gap-2">
								<Switch
									checked={fx.enabled}
									aria-label={def.name}
									onCheckedChange={(checked) => patchOne(fx.id, { enabled: checked })}
								/>
								<span className="font-medium">{def.name}</span>
							</div>
							<div className="flex items-center gap-2">
								{!alone && <span className="text-muted-foreground tabular-nums">{Math.round(fx.amount * 100)}</span>}
								<Button
									variant="text"
									size="sm"
									className="text-muted-foreground h-auto p-0 text-xs"
									onClick={() => removeFx({ editor, targets, id: fx.id })}
								>
									Remove
								</Button>
							</div>
						</div>
						{alone ? (
							<LiveDeepSetting element={alone.element} trackId={alone.track.id} path={fxPath(fx.id)} />
						) : (
						<Slider
							min={0}
							max={1}
							step={0.01}
							value={[fx.amount]}
							aria-label="Strength"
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
						)}
					</div>
				);
			})}
		</div>
	);
}
