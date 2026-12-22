// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import type { AudioElement, VideoElement } from "@/timeline";
import { Button } from "@/components/ui/button";
import {
	Section,
	SectionContent,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { cn } from "@/utils/ui";
import { analyzeBeats, toMono } from "@/audio-effects/beats";
import { getBeatTimelineTimes } from "@/audio-effects/beat-markers";
import { resolveAudioBufferForAsset } from "@/media/audio";
import { CutAtTimesCommand } from "@/commands/timeline/element/cut-at-times";
import { fitClipsToBeatsWithToast } from "@/beat-sync";

const STEPS = [
	{ value: 1, label: "Every beat" },
	{ value: 2, label: "Every 2" },
	{ value: 4, label: "Every 4" },
];

/** Finds the beats of a music clip, shows them as dots and cuts video on them. */
export function BeatsSection({
	element,
	trackId,
}: {
	element: AudioElement | VideoElement;
	trackId: string;
}) {
	const editor = useEditor();
	const [busy, setBusy] = useState(false);
	const beats = element.beats;

	const patch = (next: AudioElement["beats"]) =>
		editor.timeline.updateElements({
			updates: [{ trackId, elementId: element.id, patch: { beats: next } }],
		});

	const detect = async () => {
		const mediaId = "mediaId" in element ? element.mediaId : null;
		const asset = mediaId ? editor.media.getAssets().find((item) => item.id === mediaId) : null;
		if (!asset) {
			toast.error("Beats can be found for imported music and videos");
			return;
		}
		setBusy(true);
		const toastId = toast.loading("Listening for beats…");
		const context = new AudioContext();
		try {
			const buffer = await resolveAudioBufferForAsset({ asset, audioContext: context });
			if (!buffer) throw new Error("This clip has no sound");
			// Analyse off the busy moment of the click so the toast can paint.
			await new Promise((resolve) => setTimeout(resolve, 30));
			const result = analyzeBeats(toMono(buffer), buffer.sampleRate);
			if (result.beats.length < 2) throw new Error("No steady beat found");
			patch({ times: result.beats, bpm: result.bpm, step: beats?.step ?? 1 });
			toast.success(`${Math.round(result.bpm)} BPM, ${result.beats.length} beats`, {
				id: toastId,
				description: "Yellow dots mark the beats. Clips snap to them when you drag.",
			});
		} catch (error) {
			toast.error("Couldn't find beats", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			void context.close().catch(() => {});
			setBusy(false);
		}
	};

	const cutOnBeats = () => {
		const times = getBeatTimelineTimes(element);
		if (times.length === 0) return;
		const command = new CutAtTimesCommand(times);
		editor.command.execute({ command });
		const cuts = command.getCutCount();
		if (cuts === 0) toast.info("No video under the beats to cut");
		else toast.success(`Cut the video at ${cuts} beats`);
	};

	return (
		<Section collapsible sectionKey={`${element.id}:beats`}>
			<SectionHeader>
				<SectionTitle>Beats</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					{beats ? (
						<>
							<p className="text-sm">
								{`${Math.round(beats.bpm)} BPM, ${beats.times.length} beats`}
							</p>
							<div className="grid grid-cols-3 gap-1.5">
								{STEPS.map((step) => (
									<button
										key={step.value}
										type="button"
										aria-pressed={(beats.step ?? 1) === step.value}
										onClick={() => patch({ ...beats, step: step.value })}
										className={cn(
											"rounded-md border px-1 py-1 text-xs",
											(beats.step ?? 1) === step.value
												? "border-transparent bg-foreground text-background font-medium"
												: "border-transparent bg-accent hover:bg-muted",
										)}
									>
										{step.label}
									</button>
								))}
							</div>
							<div className="grid grid-cols-2 gap-2">
								<Button size="sm" onClick={cutOnBeats}>
									Cut video on beats
								</Button>
								<Button size="sm" className="col-span-2" onClick={() => void fitClipsToBeatsWithToast(editor)}>
									Make every clip change on the beat
								</Button>
								<Button size="sm" variant="outline" onClick={() => patch(undefined)}>
									Clear beats
								</Button>
							</div>
						</>
					) : (
						<Button size="sm" variant="outline" disabled={busy} onClick={detect}>
							{busy ? "Listening…" : "Find beats"}
						</Button>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}
