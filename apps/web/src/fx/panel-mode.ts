// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { create } from "zustand";
import { openTool } from "@/components/editor/open-tool";
import type { FxGroup } from "./definitions";

/** What the Effects panel adds: a layer on the timeline, an effect on the clip itself, a camera, or a blur layer. */
export type EffectsMode = "timeline" | "clip" | "camera" | "layer";

export const useEffectsPanel = create<{ mode: EffectsMode; startAt: FxGroup | null }>()(() => ({ mode: "timeline", startAt: null }));

/** Opens the effects for the selected clip, at one of their sections if named. */
export function openClipEffects(startAt: FxGroup | null = null): void {
	useEffectsPanel.setState({ mode: "clip", startAt });
	openTool("effects");
}
