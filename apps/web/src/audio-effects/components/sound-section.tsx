// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { ElementSetting } from "@/components/editor/panels/properties/components/element-params-tab";
import { Section, SectionContent, SectionFields } from "@/components/section";
import type { AudioElement, VideoElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";

const LONGEST_FADE = 10;

/** How loud a clip is, and how it comes in and goes out. */
export function SoundSection({ element, trackId }: { element: AudioElement | VideoElement; trackId: string }) {
	const setting = { element, trackId };
	// A fade can't be longer than the clip it is on.
	const seconds = Math.floor((element.duration / TICKS_PER_SECOND) * 10) / 10;
	const ends = [0, Math.max(0.5, Math.min(LONGEST_FADE, seconds))] as const;
	return (
		<Section sectionKey={`${element.id}:audio`}>
			<SectionContent className="pt-4">
				<SectionFields>
					<ElementSetting {...setting} name="volume" />
					<ElementSetting {...setting} name="muted" />
					<ElementSetting {...setting} name="audio.fadeIn" ends={ends} />
					<ElementSetting {...setting} name="audio.fadeOut" ends={ends} />
				</SectionFields>
			</SectionContent>
		</Section>
	);
}
