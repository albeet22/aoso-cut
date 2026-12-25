// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { toast } from "sonner";
import { ElementSetting } from "@/components/editor/panels/properties/components/element-params-tab";
import { Section, SectionContent, SectionFields, SectionHeader, SectionTitle } from "@/components/section";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { usePanelQuery } from "@/search/panel-query";
import { addCamera, spreadInDepth } from "@/stage/actions";
import type { EffectElement } from "@/timeline";
import { MoveLibrary } from "./move-library";

/** In the Effects panel: tap a move, and a camera goes over the clip at the playhead. */
export function CameraPanel() {
	const editor = useEditor();
	const [query, setQuery] = usePanelQuery();
	return (
		<div className="flex flex-col gap-4">
			<p className="text-muted-foreground text-xs">A camera films every track below it. Tap a move to add one.</p>
			<MoveLibrary
				query={query}
				onQuery={setQuery}
				onPick={(move) => {
					addCamera(editor, move);
					toast.success("Camera added", { description: "Change its zoom, angle and focus in the clip settings." });
				}}
			/>
		</div>
	);
}

const PARTS = [
	{ title: "Movement", names: ["camera.zoom", "camera.dolly", "camera.x", "camera.y"] },
	{ title: "Angle", names: ["camera.turnY", "camera.turnX", "camera.roll"] },
	{ title: "Focus", names: ["camera.blur", "camera.focus"] },
	{ title: "Hand shake", names: ["camera.shake"] },
] as const;

/** The settings of one camera on the timeline. */
export function CameraTab({ element, trackId }: { element: EffectElement; trackId: string }) {
	const editor = useEditor();
	const spread = () => {
		if (spreadInDepth(editor, element) > 1) return;
		toast.info("Nothing to spread", { description: "Put clips on more than one track under the camera." });
	};
	return (
		<>
			{PARTS.map(({ title, names }) => (
				<Section key={title} collapsible sectionKey={`${element.id}:${title}`}>
					<SectionHeader>
						<SectionTitle>{title}</SectionTitle>
					</SectionHeader>
					<SectionContent>
						<SectionFields>
							{names.map((name) => (
								<ElementSetting
									key={name}
									element={element}
									trackId={trackId}
									name={name}
									label={name === "camera.shake" ? "Strength" : undefined}
								/>
							))}
						</SectionFields>
					</SectionContent>
				</Section>
			))}
			<div className="flex flex-col gap-3 px-4 py-3">
				<ElementSetting element={element} trackId={trackId} name="camera.fill" />
				<Button variant="secondary" size="sm" className="self-start" onClick={spread}>
					Spread layers in depth
				</Button>
				<p className="text-muted-foreground text-xs leading-5">
					Puts the tracks at different distances. They look the same until the camera moves.
				</p>
			</div>
		</>
	);
}
