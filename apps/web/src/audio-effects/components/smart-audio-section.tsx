// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { AudioElement, TimelineElement, VideoElement } from "@/timeline";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { cn } from "@/utils/ui";
import { toMono } from "@/audio-effects/beats";
import {
	type AudioEq,
	DEFAULT_DUCK_DB,
	detectVoiceIntervals,
	EQ_LIMIT_DB,
	EQ_PRESETS,
	hasEq,
	LOUDNESS_TARGET,
	loudnessGain,
	measureLoudness,
	tidyIntervals,
} from "@/audio-effects/smart-audio";
import { resolveAudioBufferForAsset } from "@/media/audio";
import { getClipTimeAtSourceTime } from "@/retime";
import { TICKS_PER_SECOND } from "@/wasm";

type AudioClip = AudioElement | VideoElement;

const FLAT: AudioEq = { low: 0, mid: 0, high: 0 };

/** Decoded sound of a clip's source file, or null. */
async function loadClipBuffer(
	editor: EditorCore,
	element: AudioClip,
	context: AudioContext,
): Promise<AudioBuffer | null> {
	if ("mediaId" in element && element.mediaId) {
		const asset = editor.media.getAssets().find((item) => item.id === element.mediaId);
		return asset ? resolveAudioBufferForAsset({ asset, audioContext: context }) : null;
	}
	if (element.type === "audio" && element.buffer) return element.buffer;
	if (element.type === "audio" && "sourceUrl" in element && element.sourceUrl) {
		const response = await fetch(element.sourceUrl);
		return context.decodeAudioData(await response.arrayBuffer());
	}
	return null;
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
	return Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
}

/** Voice intervals of one clip, on the timeline in seconds. */
function clipIntervalsOnTimeline(element: AudioClip, sourceIntervals: Array<[number, number]>): Array<[number, number]> {
	const start = element.startTime / TICKS_PER_SECOND;
	const end = (element.startTime + element.duration) / TICKS_PER_SECOND;
	const toTimeline = (seconds: number) => {
		const sourceTicks = seconds * TICKS_PER_SECOND - element.trimStart;
		const clip = getClipTimeAtSourceTime({ sourceTime: Math.max(0, sourceTicks), retime: element.retime });
		return start + clip / TICKS_PER_SECOND;
	};
	const out: Array<[number, number]> = [];
	for (const [a, b] of sourceIntervals) {
		const ta = Math.max(start, toTimeline(a));
		const tb = Math.min(end, toTimeline(b));
		if (tb > ta) out.push([ta, tb]);
	}
	return out;
}

function isAudioClip(element: TimelineElement): element is AudioClip {
	return element.type === "audio" || element.type === "video";
}

/** Equaliser, loudness and ducking for one audio or video clip. */
export function SmartAudioSection({ element, trackId }: { element: AudioClip; trackId: string }) {
	const editor = useEditor();
	const [busy, setBusy] = useState<"loudness" | "duck" | null>(null);
	const eq = element.eq ?? FLAT;

	const update = (patch: Partial<AudioClip>, commit = true) => {
		const preview = () =>
			editor.timeline.previewElements({ updates: [{ trackId, elementId: element.id, updates: patch }] });
		if (!commit) {
			preview();
			return;
		}
		if (editor.timeline.isPreviewActive()) {
			preview();
			editor.timeline.commitPreview();
			return;
		}
		editor.timeline.updateElements({ updates: [{ trackId, elementId: element.id, patch }] });
	};

	const setEq = (next: AudioEq, commit = true) => update({ eq: hasEq(next) ? next : undefined }, commit);

	const normalize = async () => {
		setBusy("loudness");
		const toastId = toast.loading("Measuring loudness…");
		const context = new AudioContext();
		try {
			const buffer = await loadClipBuffer(editor, element, context);
			if (!buffer) throw new Error("This clip has no sound");
			await new Promise((resolve) => setTimeout(resolve, 30));
			const rate = buffer.sampleRate;
			const from = Math.max(0, Math.floor((element.trimStart / TICKS_PER_SECOND) * rate));
			const to = Math.min(buffer.length, buffer.length - Math.floor((element.trimEnd / TICKS_PER_SECOND) * rate));
			const channels = channelsOf(buffer).map((data) => data.subarray(from, Math.max(from + 1, to)));
			const measured = measureLoudness(channels, rate);
			if (!Number.isFinite(measured)) throw new Error("The clip is silent");
			const gainDb = Math.round(loudnessGain(measured) * 10) / 10;
			update({ loudness: { gainDb, measured: Math.round(measured * 10) / 10 } });
			toast.success(`Loudness set to ${LOUDNESS_TARGET} LUFS (${gainDb >= 0 ? "+" : ""}${gainDb} dB)`, { id: toastId });
		} catch (error) {
			toast.error("Couldn't measure loudness", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			void context.close().catch(() => {});
			setBusy(null);
		}
	};

	const findVoices = async (amount: number) => {
		setBusy("duck");
		const toastId = toast.loading("Finding voices…");
		const context = new AudioContext();
		try {
			const scene = editor.scenes.getActiveScene();
			const tracks = [...scene.tracks.overlay, scene.tracks.main, ...scene.tracks.audio];
			const start = element.startTime;
			const end = element.startTime + element.duration;
			const others: AudioClip[] = [];
			for (const track of tracks) {
				if ((track as { muted?: boolean }).muted) continue;
				for (const other of track.elements as TimelineElement[]) {
					if (other.id === element.id || !isAudioClip(other)) continue;
					if (other.params.muted === true || other.duck) continue;
					if (other.type === "video" && other.isSourceAudioEnabled === false) continue;
					if (other.startTime >= end || other.startTime + other.duration <= start) continue;
					others.push(other);
				}
			}
			const intervals: Array<[number, number]> = [];
			for (const other of others) {
				const buffer = await loadClipBuffer(editor, other, context).catch(() => null);
				if (!buffer) continue;
				await new Promise((resolve) => setTimeout(resolve, 0));
				intervals.push(...clipIntervalsOnTimeline(other, detectVoiceIntervals(toMono(buffer), buffer.sampleRate)));
			}
			const merged = tidyIntervals(intervals, 0.35, 0.1);
			update({ duck: { amount, intervals: merged } });
			if (merged.length === 0) {
				toast.info("No voices found over this clip", {
					id: toastId,
					description: "Put a voiceover or a video with speech on the timeline above the music.",
				});
			} else {
				toast.success(`Music lowers in ${merged.length} places`, { id: toastId });
			}
		} catch (error) {
			toast.error("Couldn't find voices", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			void context.close().catch(() => {});
			setBusy(null);
		}
	};

	const duck = element.duck;

	return (
		<>
			<Section collapsible sectionKey={`${element.id}:eq`}>
				<SectionHeader>
					<SectionTitle>Equalizer</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-3">
						<div className="grid grid-cols-3 gap-1.5">
							{EQ_PRESETS.map((preset) => {
								const active =
									preset.eq.low === eq.low && preset.eq.mid === eq.mid && preset.eq.high === eq.high;
								return (
									<button
										key={preset.id}
										type="button"
										aria-pressed={active}
										onClick={() => setEq(active ? FLAT : preset.eq)}
										className={cn(
											"rounded-md border px-1 py-1 text-xs",
											active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
										)}
									>
										{preset.name}
									</button>
								);
							})}
						</div>
						{(["low", "mid", "high"] as const).map((band) => (
							<div key={band} className="flex flex-col gap-1.5">
								<div className="flex items-center justify-between text-xs">
									<span className="text-muted-foreground">
										{band === "low" ? "Bass" : band === "mid" ? "Mids" : "Treble"}
									</span>
									<span dir="ltr">{`${eq[band] > 0 ? "+" : ""}${eq[band]} dB`}</span>
								</div>
								<Slider
									value={[eq[band]]}
									min={-EQ_LIMIT_DB}
									max={EQ_LIMIT_DB}
									step={0.5}
									origin={0}
									aria-label={band === "low" ? "Bass" : band === "mid" ? "Mids" : "Treble"}
									onValueChange={([v]) => setEq({ ...eq, [band]: v }, false)}
									onValueCommit={([v]) => setEq({ ...eq, [band]: v }, true)}
								/>
							</div>
						))}
						{hasEq(element.eq) && (
							<Button variant="outline" size="sm" onClick={() => setEq(FLAT)}>
								Reset equalizer
							</Button>
						)}
					</div>
				</SectionContent>
			</Section>

			<Section collapsible sectionKey={`${element.id}:loudness`}>
				<SectionHeader>
					<SectionTitle>Loudness</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-2">
						{element.loudness ? (
							<>
								<p className="text-sm" dir="ltr">
									{`${element.loudness.measured} LUFS → ${LOUDNESS_TARGET} LUFS (${element.loudness.gainDb >= 0 ? "+" : ""}${element.loudness.gainDb} dB)`}
								</p>
								<Button variant="outline" size="sm" onClick={() => update({ loudness: undefined })}>
									Undo normalize
								</Button>
							</>
						) : (
							<>
								<p className="text-muted-foreground text-xs">
									Makes every clip equally loud (−14 LUFS, the level YouTube and TikTok use).
								</p>
								<Button variant="outline" size="sm" disabled={busy !== null} onClick={normalize}>
									{busy === "loudness" ? "Measuring…" : "Normalize loudness"}
								</Button>
							</>
						)}
					</div>
				</SectionContent>
			</Section>

			<Section collapsible sectionKey={`${element.id}:duck`}>
				<SectionHeader>
					<SectionTitle>Auto ducking</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-3">
						<div className="flex items-center justify-between gap-2">
							<span className="text-sm">Lower this clip when voices play</span>
							<Switch
								checked={Boolean(duck)}
								aria-label="Lower this clip when voices play"
								disabled={busy !== null}
								onCheckedChange={(checked) =>
									checked ? void findVoices(duck?.amount ?? DEFAULT_DUCK_DB) : update({ duck: undefined })
								}
							/>
						</div>
						{duck && (
							<>
								<div className="flex flex-col gap-1.5">
									<div className="flex items-center justify-between text-xs">
										<span className="text-muted-foreground">Lower by</span>
										<span dir="ltr">{`${duck.amount} dB`}</span>
									</div>
									<Slider
										value={[duck.amount]}
										min={3}
										max={30}
										step={1}
										aria-label="Lower by"
										onValueChange={([v]) => update({ duck: { ...duck, amount: v } }, false)}
										onValueCommit={([v]) => update({ duck: { ...duck, amount: v } }, true)}
									/>
								</div>
								<Button
									variant="outline"
									size="sm"
									disabled={busy !== null}
									onClick={() => void findVoices(duck.amount)}
								>
									{busy === "duck" ? "Finding voices…" : "Update after editing"}
								</Button>
							</>
						)}
					</div>
				</SectionContent>
			</Section>
		</>
	);
}
