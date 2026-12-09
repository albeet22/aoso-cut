// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { useEditor } from "@/editor/use-editor";
import { matchCurves } from "@/color-match/match";
import { clipHistograms } from "@/color-match/sample";
import type { ClipGrade } from "@/grade/types";
import type { TimelineElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";

function clock(ticks: number) {
	const s = Math.floor(ticks / TICKS_PER_SECOND);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Color tab: make this clip's colours like another clip's. */
export function ColorMatchSection({
	element,
	grade,
	save,
}: {
	element: TimelineElement;
	grade: ClipGrade;
	save: (next: ClipGrade) => void;
}) {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const candidates = [tracks.main, ...tracks.overlay]
		.flatMap((t) => t.elements as TimelineElement[])
		.filter((e) => (e.type === "video" || e.type === "image") && e.id !== element.id)
		.sort((a, b) => a.startTime - b.startTime);
	const [referenceId, setReferenceId] = useState<string>("");
	const [strength, setStrength] = useState(0.8);
	const [busy, setBusy] = useState(false);
	const reference = candidates.find((c) => c.id === referenceId) ?? candidates[0];

	const match = async () => {
		if (!reference) return;
		const assets = editor.media.getAssets();
		const assetOf = (e: TimelineElement) => assets.find((a) => a.id === (e as { mediaId?: string }).mediaId);
		const sourceAsset = assetOf(element);
		const referenceAsset = assetOf(reference);
		if (!sourceAsset || !referenceAsset) {
			toast.error("Couldn't read the clips' pictures");
			return;
		}
		setBusy(true);
		try {
			const [source, target] = await Promise.all([clipHistograms(element, sourceAsset), clipHistograms(reference, referenceAsset)]);
			save({ ...grade, curves: { ...grade.curves, ...matchCurves(source, target, strength) } });
			toast.success("Colours matched", { description: "Fine-tune them in Curves (red, green and blue)." });
		} catch (error) {
			toast.error("Couldn't match colours", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	return (
		<Section collapsible sectionKey={`${element.id}:color-match`}>
			<SectionHeader>
				<SectionTitle>Match colour</SectionTitle>
			</SectionHeader>
			<SectionContent>
				{candidates.length === 0 ? (
					<p className="text-muted-foreground text-xs">Add another video or picture to match this clip to.</p>
				) : (
					<div className="flex flex-col gap-2" data-color-match>
						<span className="text-muted-foreground text-xs">Make this clip look like</span>
						<select
							className="bg-background rounded-md border px-2 py-1.5 text-sm"
							value={reference?.id ?? ""}
							onChange={(e) => setReferenceId(e.target.value)}
						>
							{candidates.map((c) => (
								<option key={c.id} value={c.id}>{`${c.name} · ${clock(c.startTime)}`}</option>
							))}
						</select>
						<div className="flex justify-between text-xs">
							<span className="text-muted-foreground">Strength</span>
							<span className="tabular-nums">{`${Math.round(strength * 100)}%`}</span>
						</div>
						<Slider value={[strength]} min={0.1} max={1} step={0.05} aria-label="Strength" onValueChange={([v]) => setStrength(v)} />
						<Button size="sm" disabled={busy} onClick={() => void match()}>
							{busy ? "Matching…" : "Match colours"}
						</Button>
					</div>
				)}
			</SectionContent>
		</Section>
	);
}
