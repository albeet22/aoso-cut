// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { ArrowRightDoubleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { useEditor } from "@/editor/use-editor";
import { type TimelineTrack, timelineTimeToSnappedPixels } from "@/timeline";
import { findTrackCuts } from "@/transitions/runtime";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { cn } from "@/utils/ui";

/** Asks the editor layout (phone: the bottom sheet) to show a tool. */
export const OPEN_TOOL_EVENT = "aoso:open-tool";

/**
 * A small button on each cut between two clips, the way phone editors show
 * transitions: tap it to pick the transition for that cut. It lights up when
 * the cut has one.
 */
export function TransitionJunctions({ track, zoomLevel }: { track: TimelineTrack; zoomLevel: number }) {
	const editor = useEditor();
	const { isElementSelected } = useElementSelection();
	const cuts = findTrackCuts(track);
	if (cuts.length === 0) return null;
	return (
		<>
			{cuts.map(({ element, previous }) => {
				const has = "transitionIn" in element && Boolean(element.transitionIn);
				// With a mouse, a selected clip's edge is for trimming: the button steps aside.
				const nextToSelection =
					isElementSelected({ trackId: track.id, elementId: element.id }) ||
					isElementSelected({ trackId: track.id, elementId: previous.id });
				const left = timelineTimeToSnappedPixels({ time: element.startTime, zoomLevel });
				return (
					<button
						key={`cut-${element.id}`}
						type="button"
						aria-label={has ? "Change the transition" : "Add a transition"}
						title={has ? "Change the transition" : "Add a transition"}
						data-junction={element.id}
						className={cn(
							"absolute top-1/2 z-[6] flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border shadow-md",
							has ? "border-primary bg-primary text-primary-foreground" : "border-white/70 bg-white text-neutral-900",
							nextToSelection && "[@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-40",
						)}
						style={{ left }}
						onMouseDown={(event) => event.stopPropagation()}
						onClick={(event) => {
							event.stopPropagation();
							editor.selection.setSelectedElements({ elements: [{ trackId: track.id, elementId: element.id }] });
							useAssetsPanelStore.getState().setActiveTab("transitions");
							window.dispatchEvent(new CustomEvent(OPEN_TOOL_EVENT, { detail: "transitions" }));
						}}
					>
						<HugeiconsIcon icon={ArrowRightDoubleIcon} className="size-3.5" strokeWidth={2.5} />
					</button>
				);
			})}
		</>
	);
}
