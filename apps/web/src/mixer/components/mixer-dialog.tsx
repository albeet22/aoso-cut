// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import type { AudioTrack, TimelineTrack, VideoTrack } from "@/timeline";
import { canTrackHaveAudio } from "@/timeline/track-capabilities";
import { patchTrack } from "@/timeline/track-actions";
import { cn } from "@/utils/ui";
import { PanSlider } from "./pan-section";

const TARGETS = [
	{ id: "-14", label: "YouTube, Spotify", value: -14 },
	{ id: "-16", label: "Podcasts, Apple", value: -16 },
	{ id: "-23", label: "TV (EBU R128)", value: -23 },
];

function lufsText(value: number): string {
	return Number.isFinite(value) ? value.toFixed(1) : "—";
}

/** Whole-mix loudness while playing, against a platform target. */
function LoudnessPanel() {
	const editor = useEditor();
	const [target, setTarget] = useState(-14);
	const [values, setValues] = useState({ m: Number.NEGATIVE_INFINITY, s: Number.NEGATIVE_INFINITY, i: Number.NEGATIVE_INFINITY });
	useEffect(() => {
		let frame = 0;
		let last = 0;
		const tick = (now: number) => {
			editor.audio.sampleLoudness();
			if (now - last > 200) {
				last = now;
				const clock = editor.audio.getAudioClock();
				const meter = editor.audio.loudness;
				setValues({ m: meter.momentary(clock), s: meter.shortTerm(clock), i: meter.integrated() });
			}
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [editor]);
	const diff = Number.isFinite(values.i) ? values.i - target : null;
	const verdict =
		diff === null ? "Play the video from the start to measure." : Math.abs(diff) <= 1 ? "On target" : diff > 0 ? "Too loud" : "Too quiet";
	const bar = (value: number) => `${Math.max(0, Math.min(100, ((value + 40) / 40) * 100))}%`;
	return (
		<div className="flex flex-col gap-2" data-loudness>
			<div className="flex items-center justify-between">
				<span className="text-sm font-medium">Loudness (LUFS)</span>
				<button
					type="button"
					className="text-muted-foreground hover:text-foreground reach text-xs"
					onClick={() => {
						editor.audio.loudness.reset();
						setValues({ m: Number.NEGATIVE_INFINITY, s: Number.NEGATIVE_INFINITY, i: Number.NEGATIVE_INFINITY });
					}}
				>
					Reset
				</button>
			</div>
			<div className="grid grid-cols-3 gap-2 text-center" dir="ltr">
				{[
					{ key: "Now", value: values.m },
					{ key: "3 s", value: values.s },
					{ key: "Overall", value: values.i },
				].map((item) => (
					<div key={item.key} className="flex flex-col">
						<span className="text-lg font-semibold tabular-nums">{lufsText(item.value)}</span>
						<span className="text-muted-foreground text-[0.65rem]">{item.key}</span>
					</div>
				))}
			</div>
			<div className="bg-muted relative h-2 overflow-hidden rounded" dir="ltr">
				<div className="h-full bg-clip-audio transition-[width] duration-150" style={{ width: Number.isFinite(values.s) ? bar(values.s) : "0%" }} />
				<div className="absolute top-0 h-full w-0.5 bg-amber-400" style={{ left: bar(target) }} />
			</div>
			<div className="flex flex-wrap items-center gap-1.5">
				{TARGETS.map((t) => (
					<button
						key={t.id}
						type="button"
						aria-pressed={target === t.value}
						onClick={() => setTarget(t.value)}
						className={cn(
							"rounded-md border px-2 py-0.5 text-[0.7rem]",
							target === t.value ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
						)}
					>
						<span dir="ltr">{`${t.value}`}</span> {t.label}
					</button>
				))}
			</div>
			<span
				className={cn(
					"text-xs",
					diff === null ? "text-muted-foreground" : Math.abs(diff) <= 1 ? "text-green-600" : "text-amber-600",
				)}
			>
				{verdict}
				{diff !== null && Math.abs(diff) > 1 ? ` (${diff > 0 ? "+" : ""}${diff.toFixed(1)} LU)` : ""}
			</span>
		</div>
	);
}

type SoundTrack = VideoTrack | AudioTrack;

export function gainToDb(gain: number): string {
	if (gain <= 0.0001) return "−∞ dB";
	const db = 20 * Math.log10(gain);
	return `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`;
}

function trackLabel(track: SoundTrack, index: number, mainId: string): string {
	if (track.id === mainId) return "Main";
	return track.name?.trim() || (track.type === "audio" ? `Audio ${index + 1}` : `Video ${index + 1}`);
}

/** Per-track volume, mute and solo, with live level meters while playing. */
export function MixerDialog({ onClose }: { onClose: () => void }) {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const playing = useEditor((e) => e.playback.getIsPlaying());
	const sound = [...tracks.overlay, tracks.main, ...tracks.audio].filter(canTrackHaveAudio) as SoundTrack[];
	const anySolo = sound.some((t) => t.solo);
	const meters = useRef(new Map<string, HTMLDivElement>());
	const dragFrom = useRef(new Map<string, number>());
	const panFrom = useRef(new Map<string, number>());
	const [, force] = useState(0);

	useEffect(() => {
		let frame = 0;
		const peaks = new Map<string, number>();
		const tick = () => {
			const levels = editor.audio.getTrackLevels();
			for (const [id, el] of meters.current) {
				const level = levels.get(id) ?? 0;
				const shown = Math.max(level, (peaks.get(id) ?? 0) * 0.9);
				peaks.set(id, shown);
				el.style.width = `${Math.min(100, shown * 100)}%`;
				el.style.background = shown > 0.95 ? "#ef4444" : shown > 0.7 ? "#f59e0b" : "#22c55e";
			}
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [editor]);

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-w-lg" data-mixer>
				<DialogHeader>
					<DialogTitle>Mixer</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-3">
					{sound.length === 0 ? (
						<p className="text-muted-foreground py-6 text-center text-sm">No tracks with sound yet.</p>
					) : (
						sound.map((track, i) => {
							const volume = track.volume ?? 1;
							const silenced = track.muted || (anySolo && !track.solo);
							return (
								<div key={track.id} className={cn("flex flex-col gap-1.5 border-t pt-2.5", silenced && "opacity-60")}>
									<div className="flex items-center gap-2">
										<span className="size-2.5 rounded-full" style={{ background: track.color ?? "transparent", border: track.color ? "none" : "1px solid currentColor" }} />
										<span className="flex-1 truncate text-sm">{trackLabel(track, i, tracks.main.id)}</span>
										<span className="text-muted-foreground w-16 text-end text-xs tabular-nums" dir="ltr">
											{gainToDb(volume)}
										</span>
										<Button
											size="sm"
											variant={track.muted ? "destructive" : "outline"}
											className="h-7 w-8 px-0"
											title="Mute"
											onClick={() => editor.timeline.toggleTrackMute({ trackId: track.id })}
										>
											M
										</Button>
										<Button
											size="sm"
											variant={track.solo ? "default" : "outline"}
											className="h-7 w-8 px-0"
											title="Solo (hear only this)"
											onClick={() => patchTrack(editor, track.id, { solo: !track.solo })}
										>
											S
										</Button>
									</div>
									<Slider
										value={[volume]}
										min={0}
										max={2}
										step={0.01}
										aria-label="Volume"
										onValueChange={([v]) => {
											if (!dragFrom.current.has(track.id)) dragFrom.current.set(track.id, volume);
											patchTrack(editor, track.id, { volume: v }, { history: false });
											force((n) => n + 1);
										}}
										onValueCommit={([v]) => {
											const from = dragFrom.current.get(track.id) ?? volume;
											dragFrom.current.delete(track.id);
											patchTrack(editor, track.id, { volume: v }, { from: { volume: from } });
										}}
									/>
									<PanSlider
										label="Track pan"
										value={track.pan ?? 0}
										onChange={(pan) => {
											if (!panFrom.current.has(track.id)) panFrom.current.set(track.id, track.pan ?? 0);
											patchTrack(editor, track.id, { pan }, { history: false });
										}}
										onCommit={(pan) => {
											const from = panFrom.current.get(track.id) ?? track.pan ?? 0;
											panFrom.current.delete(track.id);
											patchTrack(editor, track.id, { pan }, { from: { pan: from } });
										}}
									/>
									<div className="bg-muted h-1.5 overflow-hidden rounded" dir="ltr">
										<div
											ref={(el) => {
												if (el) meters.current.set(track.id, el);
												else meters.current.delete(track.id);
											}}
											className="h-full w-0 rounded transition-[width] duration-75"
										/>
									</div>
								</div>
							);
						})
					)}
					<LoudnessPanel />
					<p className="text-muted-foreground text-xs">
						{playing ? "Levels move while the video plays." : "Play the video to see the levels move."}
					</p>
				</DialogBody>
				<DialogFooter>
					<Button variant="outline" onClick={() => editor.playback.toggle()}>
						{playing ? "Pause" : "Play"}
					</Button>
					<Button onClick={onClose}>Done</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export type { TimelineTrack };
