// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { PropertiesPanel } from "@/components/editor/panels/properties";
import { SafePanel } from "@/components/safe-panel";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";

/** The inspector; a problem with one clip's settings goes away with the next clip. */
export function SafeProperties() {
	const { selectedElements } = useElementSelection();
	return (
		<SafePanel resetKey={selectedElements.map((element) => element.elementId).join()}>
			<PropertiesPanel />
		</SafePanel>
	);
}
