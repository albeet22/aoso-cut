// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { type Tab, useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";

/** The phone layout listens for this: its tools open in a sheet. */
export const OPEN_TOOL_EVENT = "aoso:open-tool";

/** Shows a tool from anywhere: in the panel on a computer, in the sheet on a phone. */
export function openTool(tab: Tab): void {
	useAssetsPanelStore.getState().setActiveTab(tab);
	window.dispatchEvent(new CustomEvent(OPEN_TOOL_EVENT, { detail: tab }));
}
