// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { useEditor } from "@/editor/use-editor";
import { downloadBuffer } from "@/export";
import { buildEdl, buildFcpxml, type InterchangeAsset, stemTracks } from "@/export/interchange";
import { queueExport } from "@/export/queue";
import { TICKS_PER_SECOND } from "@/wasm";

function safeName(name: string): string {
	return name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "AOSO CUT";
}

/** Export popover: timeline files for other editors, and one sound file per track. */
export function InterchangeSection({ onDone }: { onDone: () => void }) {
	const editor = useEditor();

	const context = () => {
		const project = editor.project.getActive();
		const assets: InterchangeAsset[] = editor.media.getAssets().map((a) => ({
			id: a.id,
			name: a.name,
			type: a.type as InterchangeAsset["type"],
			duration: a.duration,
			width: a.width,
			height: a.height,
			hasAudio: a.hasAudio,
		}));
		return {
			project,
			tracks: editor.scenes.getActiveScene().tracks,
			assets,
			settings: {
				title: project.metadata.name,
				fps: project.settings.fps,
				width: project.settings.canvasSize.width,
				height: project.settings.canvasSize.height,
				ticksPerSecond: TICKS_PER_SECOND,
			},
		};
	};

	const save = (text: string, extension: string, mimeType: string) => {
		const { project } = context();
		const buffer = new TextEncoder().encode(text).buffer as ArrayBuffer;
		downloadBuffer({ buffer, filename: `${safeName(project.metadata.name)}${extension}`, mimeType });
		toast.success("Timeline file saved", {
			description: "Keep the original video files next to it so the other editor can find them.",
		});
	};

	const stems = () => {
		const { project, tracks } = context();
		const list = stemTracks(tracks);
		if (list.length === 0) {
			toast.info("No track with sound");
			return;
		}
		for (const stem of list) {
			queueExport(editor, {
				filename: `${safeName(project.metadata.name)} - ${safeName(stem.name)}.wav`,
				mimeType: "audio/wav",
				options: {
					format: "wav",
					quality: "high",
					includeAudio: true,
					tracks: stem.tracks,
					background: project.settings.background,
				},
			});
		}
		toast.success(`${list.length} sound files queued`, {
			description: "Each track is saved as its own WAV, all starting at 0:00.",
		});
		onDone();
	};

	return (
		<Section collapsible defaultOpen={false}>
			<SectionHeader>
				<SectionTitle>For other editors</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-2" data-interchange>
					<p className="text-muted-foreground text-xs">
						Send the cuts to DaVinci Resolve, Final Cut or Premiere, or the sound to a mixing app. Effects, text and
						transitions stay here.
					</p>
					<div className="grid grid-cols-2 gap-2">
						<Button
							variant="outline"
							onClick={() => {
								const c = context();
								save(buildFcpxml(c.tracks, c.assets, c.settings), ".fcpxml", "application/xml");
							}}
						>
							FCPXML
						</Button>
						<Button
							variant="outline"
							onClick={() => {
								const c = context();
								save(buildEdl(c.tracks, c.assets, c.settings), ".edl", "text/plain");
							}}
						>
							EDL
						</Button>
					</div>
					<Button variant="outline" onClick={stems}>
						Sound per track (WAV)
					</Button>
				</div>
			</SectionContent>
		</Section>
	);
}
