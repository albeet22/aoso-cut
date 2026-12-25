// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import { layerName } from "@/stage/link";
import type { TimelineElement } from "@/timeline";
import { type LookPart, lookPatch, sharedParts } from "../look";

/** The clip whose look was copied, as it was then, and whether the window to paste it is open. */
export const useLook = create<{ from: TimelineElement | null; isPasting: boolean }>()(() => ({ from: null, isPasting: false }));

const selectedOf = (editor: EditorCore) =>
	editor.timeline.getElementsWithTracks({ elements: editor.selection.getSelectedElements() });

export function copyLook(editor: EditorCore): void {
	const [first] = selectedOf(editor);
	if (!first) return;
	useLook.setState({ from: structuredClone(first.element) });
	toast.success("Look copied", { description: "Select other clips, then paste it." });
}

export function openPasteLook(editor: EditorCore): void {
	const { from } = useLook.getState();
	if (!from) {
		toast.info("No look copied yet");
		return;
	}
	const targets = selectedOf(editor).map(({ element }) => element);
	if (sharedParts(from, targets).length === 0) {
		toast.info("Select the clips to give it to");
		return;
	}
	useLook.setState({ isPasting: true });
}

export function PasteLookDialog() {
	const { from, isPasting } = useLook();
	const close = () => useLook.setState({ isPasting: false });
	return (
		<Dialog open={isPasting && from !== null} onOpenChange={(open) => !open && close()}>
			<DialogContent className="max-w-sm" data-paste-look>{from && <Choices from={from} onClose={close} />}</DialogContent>
		</Dialog>
	);
}

function Choices({ from, onClose }: { from: TimelineElement; onClose: () => void }) {
	const editor = useEditor();
	const targets = selectedOf(editor);
	const parts = sharedParts(
		from,
		targets.map(({ element }) => element),
	);
	const [chosen, setChosen] = useState<ReadonlySet<LookPart>>(() => new Set(parts.filter((part) => !part.isExtra).map((part) => part.id)));
	const toggle = (id: LookPart, isOn: boolean) =>
		setChosen((now) => {
			const next = new Set(now);
			if (isOn) next.add(id);
			else next.delete(id);
			return next;
		});
	const paste = () => {
		editor.timeline.updateElements({
			updates: targets.map(({ track, element }) => ({
				trackId: track.id,
				elementId: element.id,
				patch: lookPatch({ from, to: element, parts: chosen }),
			})),
		});
		onClose();
	};
	return (
		<>
			<DialogHeader>
				<DialogTitle>Paste look</DialogTitle>
				<DialogDescription>
					<span>From</span> <bdi data-no-translate>{layerName(from)}</bdi>
				</DialogDescription>
			</DialogHeader>
			<DialogBody className="gap-0 py-3">
				{parts.map((part) => (
					<label key={part.id} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
						<span>{part.name}</span>
						<Switch checked={chosen.has(part.id)} aria-label={part.name} onCheckedChange={(isOn) => toggle(part.id, isOn)} />
					</label>
				))}
			</DialogBody>
			<DialogFooter>
				<Button variant="outline" onClick={onClose}>
					Cancel
				</Button>
				<Button disabled={chosen.size === 0} onClick={paste}>
					{targets.length > 1 ? `Paste to ${targets.length} clips` : "Paste"}
				</Button>
			</DialogFooter>
		</>
	);
}
