// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { ElementSetting } from "@/components/editor/panels/properties/components/element-params-tab";
import { SettingRow } from "@/components/editor/panels/properties/components/number-row";
import { Section, SectionContent, SectionFields, SectionHeader, SectionTitle, StrengthSection } from "@/components/section";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useEditor } from "@/editor/use-editor";
import { CONTROL_GRAPHIC } from "@/graphics/definitions/control";
import { addControlLayer, linkClips } from "@/stage/actions";
import { rootOf } from "@/stage/copies";
import { layerName, possibleCarriers } from "@/stage/link";
import type { TimelineElement, VisualElement } from "@/timeline";

const NOBODY = "nobody";
const NEW_CONTROL = "new-control";

type Props = { element: VisualElement; trackId: string };

/** Turned away from the viewer, nearer or farther, and smeared while it moves. */
export function SpaceSections({ element, trackId }: Props) {
	const editor = useEditor();
	const setParam = (name: string, value: number) => {
		editor.timeline.previewElements({
			updates: [
				{ trackId, elementId: element.id, updates: { params: { ...element.params, [name]: value } } as Partial<TimelineElement> },
			],
		});
		editor.timeline.commitPreview();
	};
	const isControl = element.type === "graphic" && element.definitionId === CONTROL_GRAPHIC;

	return (
		<>
			<Section collapsible sectionKey={`${element.id}:space`}>
				<SectionHeader>
					<SectionTitle>3D</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<SectionFields>
						<ElementSetting element={element} trackId={trackId} name="transform.turnY" />
						<ElementSetting element={element} trackId={trackId} name="transform.turnX" />
						<ElementSetting element={element} trackId={trackId} name="transform.depth" />
						{(element.type === "video" || element.type === "image") && (
							<ElementSetting element={element} trackId={trackId} name="edges" />
						)}
					</SectionFields>
				</SectionContent>
			</Section>
			{!isControl && (
				<StrengthSection
					title="Motion blur"
					name="motion-blur"
					strength={Number(element.params.motionBlur ?? 0)}
					first={1}
					onChange={(strength) => setParam("motionBlur", strength)}
				>
					<ElementSetting element={element} trackId={trackId} name="motionBlur" label="Strength" />
				</StrengthSection>
			)}
			<CarriedBy element={element} trackId={trackId} />
		</>
	);
}

/** The clip that carries this one, picked from those on screen with it. */
function CarriedBy({ element, trackId }: Props) {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const choices = possibleCarriers(tracks, element);
	const current = choices.find((choice) => rootOf(choice) === element.link?.to);
	const ref = [{ trackId, elementId: element.id }];

	return (
		<div className="flex flex-col gap-1 border-b px-4 py-2" data-part="carried-by">
			<SettingRow label="Moves with">
				<Select
					value={current?.id ?? NOBODY}
					onValueChange={(id) => {
						if (id === NEW_CONTROL) addControlLayer(editor, ref);
						else linkClips(editor, ref, choices.find((choice) => choice.id === id) ?? null);
					}}
				>
					<SelectTrigger className="w-32 shrink-0" aria-label="Moves with">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={NOBODY}>Nothing</SelectItem>
						{choices.map((choice) => (
							<SelectItem key={choice.id} value={choice.id}>
								<span data-no-translate={choice.name === "Control layer" ? undefined : true}>{layerName(choice)}</span>
							</SelectItem>
						))}
						<SelectSeparator />
						<SelectItem value={NEW_CONTROL}>New control layer</SelectItem>
					</SelectContent>
				</Select>
			</SettingRow>
			{current && (
				<p className="text-muted-foreground text-xs leading-5">It moves, turns and grows along with that clip.</p>
			)}
		</div>
	);
}

/** For several clips at once: one invisible layer to move them all. */
export function CarryTogether() {
	const editor = useEditor();
	const refs = useEditor((e) => e.selection.getSelectedElements());
	return (
		<div className="flex flex-col gap-2 border-b p-3">
			<span className="text-sm font-medium">Move together</span>
			<p className="text-muted-foreground text-xs">Adds an invisible control layer. Move, turn or size it and these clips follow.</p>
			<Button variant="secondary" size="sm" className="self-start" onClick={() => addControlLayer(editor, refs)}>
				Add control layer
			</Button>
		</div>
	);
}
