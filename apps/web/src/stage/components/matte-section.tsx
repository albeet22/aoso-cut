// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { SettingRow } from "@/components/editor/panels/properties/components/number-row";
import { SectionFields } from "@/components/section";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useEditor } from "@/editor/use-editor";
import { CONTROL_GRAPHIC } from "@/graphics/definitions/control";
import { rootOf } from "@/stage/copies";
import { layerName, layersBeside } from "@/stage/link";
import type { LayerMatte, TimelineElement, VisualElement } from "@/timeline";

const NOTHING = "nothing";

/** Shows a clip only where another one is: a video inside a word, a picture in a drawn shape. */
export function MatteSection({ element, trackId }: { element: VisualElement; trackId: string }) {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const choices = layersBeside(tracks, element).filter(
		(other) => other.matte?.by !== rootOf(element) && !(other.type === "graphic" && other.definitionId === CONTROL_GRAPHIC),
	);
	const { matte } = element;
	const current = choices.find((choice) => rootOf(choice) === matte?.by);
	const save = (next: LayerMatte | undefined) =>
		editor.timeline.updateElements({
			updates: [{ trackId, elementId: element.id, patch: { matte: next } as Partial<TimelineElement> }],
		});

	return (
		<div className="border-b px-4 py-3" data-part="matte">
			<SectionFields>
				<SettingRow label="Shows inside">
					<Select
						value={current?.id ?? NOTHING}
						onValueChange={(id) => {
							const by = choices.find((choice) => choice.id === id);
							save(by && { from: "shape", ...matte, by: rootOf(by) });
						}}
					>
						<SelectTrigger className="w-32 shrink-0" aria-label="Shows inside">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={NOTHING}>The whole frame</SelectItem>
							{choices.map((choice) => (
								<SelectItem key={choice.id} value={choice.id}>
									<span data-no-translate>{layerName(choice)}</span>
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</SettingRow>
				{matte && current && (
					<>
						<SettingRow label="Follows">
							<Select value={matte.from} onValueChange={(from) => save({ ...matte, from: from as LayerMatte["from"] })}>
								<SelectTrigger className="w-32 shrink-0" aria-label="Follows">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="shape">Its shape</SelectItem>
									<SelectItem value="light">Its bright parts</SelectItem>
								</SelectContent>
							</Select>
						</SettingRow>
						<SettingRow label="Outside instead">
							<Switch
								checked={matte.inverted ?? false}
								aria-label="Outside instead"
								onCheckedChange={(inverted) => save({ ...matte, inverted: inverted || undefined })}
							/>
						</SettingRow>
					</>
				)}
			</SectionFields>
		</div>
	);
}
