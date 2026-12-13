// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { VoiceIcon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import type { TextElement } from "@/timeline/types";
import { useTtsDraft } from "./draft";

/** In a text clip's properties (computer): sends its text to "Text to speech". */
export function ReadAloudButton({ element }: { element: TextElement }) {
	// Phones have "Read aloud" in the clip's action row instead.
	const [phone, setPhone] = useState(true);
	useEffect(() => setPhone(window.matchMedia("(max-width: 820px)").matches), []);
	if (phone) return null;
	const text = String((element.params as { content?: unknown }).content ?? "").trim();
	return (
		<div className="px-4 pb-4">
			<Button
				variant="outline"
				className="w-full gap-2"
				disabled={!text}
				onClick={() => {
					useTtsDraft.getState().set(text, element.startTime);
					useAssetsPanelStore.getState().setActiveTab("sounds");
				}}
			>
				<HugeiconsIcon icon={VoiceIcon} className="size-4" />
				Read aloud (text to speech)
			</Button>
		</div>
	);
}
