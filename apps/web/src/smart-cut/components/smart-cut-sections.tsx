// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { TracksSnapshotCommand } from "@/commands/timeline";
import { useEditor } from "@/editor/use-editor";
import type { AudioElement, TimelineElement, VideoElement } from "@/timeline";
import { assetOf, withProgress } from "@/tracking/components/motion-tab";
import { TICKS_PER_SECOND } from "@/wasm";
import { clipMonoSound, sceneCutTimes, silenceRanges, suggestSilenceThreshold } from "../analyze";
import { boomerangClip, repeatClip } from "../loop";
import { removeRanges, splitAtTimes } from "../ranges";
import { DEFAULT_SILENCE } from "../silence";

function Field({
	label,
	value,
	children,
}: {
	label: string;
	value: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span dir="ltr">{value}</span>
			</div>
			{children}
		</div>
	);
}

type Sound = Awaited<ReturnType<typeof clipMonoSound>>;

/** Audio tab: cut the pauses out of speech. */
export function SilenceSection({ element, trackId }: { element: AudioElement | VideoElement; trackId: string }) {
	const editor = useEditor();
	const [threshold, setThreshold] = useState(DEFAULT_SILENCE.thresholdDb);
	const [minSilence, setMinSilence] = useState(DEFAULT_SILENCE.minSilence);
	const [padding, setPadding] = useState(DEFAULT_SILENCE.padding);
	const [sound, setSound] = useState<{ id: string; data: NonNullable<Sound> } | null>(null);
	const [busy, setBusy] = useState(false);

	const options = { thresholdDb: threshold, minSilence, padding };
	const loaded = sound && sound.id === `${element.id}:${element.trimStart}:${element.duration}` ? sound.data : null;
	const ranges = loaded ? silenceRanges(element, loaded, options) : [];
	const total = ranges.reduce((sum, [a, b]) => sum + (b - a), 0) / TICKS_PER_SECOND;

	const listen = async () => {
		const mediaId = "mediaId" in element ? element.mediaId : null;
		const asset = mediaId ? editor.media.getAssets().find((a) => a.id === mediaId) : null;
		if (!asset) {
			toast.error("Pauses can be found in imported videos and sound");
			return;
		}
		setBusy(true);
		const toastId = toast.loading("Listening for pauses…");
		try {
			await new Promise((resolve) => setTimeout(resolve, 30));
			const data = await clipMonoSound(element, asset);
			if (!data || data.samples.length === 0) throw new Error("This clip has no sound");
			setThreshold(suggestSilenceThreshold(data));
			setSound({ id: `${element.id}:${element.trimStart}:${element.duration}`, data });
			toast.dismiss(toastId);
		} catch (error) {
			toast.error("Couldn't read the sound", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setBusy(false);
		}
	};

	const remove = () => {
		if (ranges.length === 0) return;
		const before = editor.scenes.getActiveScene().tracks;
		const result = removeRanges(before, trackId, element.id, ranges);
		if (result.cuts === 0) return;
		const command = new TracksSnapshotCommand({ before, after: result.tracks });
		command.label = "Remove pauses";
		editor.command.execute({ command });
		setSound(null);
		toast.success(`Removed ${result.cuts} pauses`, {
			description: `The video is ${(result.removed / TICKS_PER_SECOND).toFixed(1)}s shorter. Ctrl+Z brings them back.`,
		});
	};

	return (
		<Section collapsible sectionKey={`${element.id}:silence`}>
			<SectionHeader>
				<SectionTitle>Remove pauses</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					<p className="text-muted-foreground text-xs">Cuts the quiet gaps between sentences and closes them up.</p>
					{loaded ? (
						<>
							<Field label="Quiet below" value={`${threshold} dB`}>
								<Slider
									value={[threshold]}
									min={-60}
									max={-20}
									step={1}
									aria-label="Quiet below"
									onValueChange={([v]) => setThreshold(v)}
								/>
							</Field>
							<Field label="Shortest pause" value={`${minSilence.toFixed(1)}s`}>
								<Slider
									value={[minSilence * 10]}
									min={2}
									max={20}
									step={1}
									aria-label="Shortest pause"
									onValueChange={([v]) => setMinSilence(v / 10)}
								/>
							</Field>
							<Field label="Keep around words" value={`${padding.toFixed(2)}s`}>
								<Slider
									value={[Math.round(padding * 100)]}
									min={0}
									max={40}
									step={1}
									aria-label="Keep around words"
									onValueChange={([v]) => setPadding(v / 100)}
								/>
							</Field>
							<p className="text-sm">{`${ranges.length} pauses, ${total.toFixed(1)}s`}</p>
							<Button size="sm" disabled={ranges.length === 0} onClick={remove}>
								Remove pauses
							</Button>
						</>
					) : (
						<Button size="sm" variant="outline" disabled={busy} onClick={() => void listen()}>
							{busy ? "Listening…" : "Find pauses"}
						</Button>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}

/** Speed tab (video): split at shot changes, repeat, boomerang. */
export function ClipToolsSection({ element, trackId }: { element: VideoElement; trackId: string }) {
	const editor = useEditor();
	const [sensitivity, setSensitivity] = useState(0.5);
	const [busy, setBusy] = useState(false);

	const splitScenes = async () => {
		const asset = assetOf(editor, element);
		if (!asset) return;
		setBusy(true);
		try {
			const times = await withProgress("Looking for scene changes…", (onProgress, isCancelled) =>
				sceneCutTimes({ element, asset, sensitivity, onProgress, isCancelled }),
			);
			if (!times) return;
			const before = editor.scenes.getActiveScene().tracks;
			const result = splitAtTimes(before, trackId, element.id, times);
			if (result.cuts === 0) {
				toast.info("No scene changes found", { description: "Try a higher sensitivity." });
				return;
			}
			const command = new TracksSnapshotCommand({ before, after: result.tracks });
			command.label = "Split scenes";
			editor.command.execute({ command });
			toast.success(`Split into ${result.cuts + 1} scenes`);
		} catch (error) {
			toast.error("Couldn't find scenes", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	const boomerang = async (rounds: number) => {
		setBusy(true);
		try {
			await boomerangClip(editor, trackId, element, rounds);
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<Section collapsible sectionKey={`${element.id}:scenes`}>
				<SectionHeader>
					<SectionTitle>Split scenes</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-3">
						<p className="text-muted-foreground text-xs">Cuts a long video into its separate shots.</p>
						<Field label="Sensitivity" value={`${Math.round(sensitivity * 100)}%`}>
							<Slider
								value={[Math.round(sensitivity * 100)]}
								min={0}
								max={100}
								step={5}
								aria-label="Sensitivity"
								onValueChange={([v]) => setSensitivity(v / 100)}
							/>
						</Field>
						<Button size="sm" disabled={busy} onClick={() => void splitScenes()}>
							Split at scene changes
						</Button>
					</div>
				</SectionContent>
			</Section>
			<Section collapsible sectionKey={`${element.id}:loop`}>
				<SectionHeader>
					<SectionTitle>Boomerang & repeat</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-2">
						<div className="grid grid-cols-2 gap-2">
							<Button size="sm" variant="outline" disabled={busy} onClick={() => void boomerang(1)}>
								Boomerang
							</Button>
							<Button size="sm" variant="outline" disabled={busy} onClick={() => void boomerang(2)}>
								Boomerang ×2
							</Button>
						</div>
						<div className="grid grid-cols-3 gap-2">
							{[2, 3, 4].map((n) => (
								<Button
									key={n}
									size="sm"
									variant="outline"
									disabled={busy}
									onClick={() => repeatClip(editor, trackId, element as TimelineElement, n)}
								>
									{`Repeat ×${n}`}
								</Button>
							))}
						</div>
					</div>
				</SectionContent>
			</Section>
		</>
	);
}
