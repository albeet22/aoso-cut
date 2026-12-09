// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { TracksSnapshotCommand } from "@/commands/timeline";
import type { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import {
	angleRange,
	buildMulticamTracks,
	findAngles,
	programSegments,
	type AngleCut,
} from "@/multicam/program";
import { generateUUID } from "@/utils/id";
import { cn } from "@/utils/ui";
import { TICKS_PER_SECOND, type MediaTime } from "@/wasm";

const KEYS = ["1", "2", "3", "4"];

/** Opens the multicam view for the selected clips (2–4 videos). */
export function openMulticam(editor: EditorCore, open: (ids: string[]) => void) {
	const selected = editor.selection.getSelectedElements().map((s) => s.elementId);
	const angles = findAngles(editor.scenes.getActiveScene().tracks, selected);
	if (angles.length < 2) {
		toast.error("Select 2 to 4 video clips first", {
			description: "Put each camera on its own track, line them up (Sync by audio), select them all, then open Multicam.",
		});
		return;
	}
	open(angles.slice(0, 4).map((a) => a.id));
}

function clock(ticks: number): string {
	const s = Math.max(0, ticks / TICKS_PER_SECOND);
	return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}

export function MulticamDialog({ angleIds, onClose }: { angleIds: string[]; onClose: () => void }) {
	const editor = useEditor();
	const tracks = editor.scenes.getActiveScene().tracks;
	const angles = useMemo(() => findAngles(tracks, angleIds), [tracks, angleIds]);
	const range = useMemo(() => angleRange(angles), [angles]);
	const assets = editor.media.getAssets();
	const [cuts, setCuts] = useState<AngleCut[]>([]);
	const [live, setLive] = useState(0);
	const [playing, setPlaying] = useState(editor.playback.getIsPlaying());
	const [now, setNow] = useState<number>(editor.playback.getCurrentTime());
	const [soundFrom, setSoundFrom] = useState<number | null>(null);
	const videos = useRef<Array<HTMLVideoElement | null>>([]);

	// Start at the beginning of the angles.
	useEffect(() => {
		const t = editor.playback.getCurrentTime();
		if (t < range.start || t >= range.end) editor.playback.seek({ time: range.start as MediaTime });
		return () => editor.playback.pause();
	}, [editor, range]);

	// Keep every angle's picture in step with the playhead.
	useEffect(() => {
		let frame = 0;
		const tick = () => {
			const time = editor.playback.getCurrentTime();
			const isPlaying = editor.playback.getIsPlaying();
			setNow(time);
			setPlaying(isPlaying);
			angles.forEach((angle, i) => {
				const video = videos.current[i];
				if (!video) return;
				const local = (time - angle.startTime + angle.trimStart) / TICKS_PER_SECOND;
				const inside = time >= angle.startTime && time < angle.startTime + angle.duration;
				video.style.opacity = inside ? "1" : "0.15";
				if (!inside) {
					if (!video.paused) video.pause();
					return;
				}
				const drift = Math.abs(video.currentTime - local);
				if (isPlaying) {
					if (video.paused) void video.play().catch(() => undefined);
					if (drift > 0.25) video.currentTime = local;
				} else {
					if (!video.paused) video.pause();
					if (drift > 0.04) video.currentTime = local;
				}
			});
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [editor, angles]);

	// The angle on air right now (from the switches so far).
	useEffect(() => {
		const segments = programSegments(cuts, range);
		const current = segments.find((s) => now >= s.start && now < s.end);
		if (current) setLive(current.angle);
	}, [cuts, now, range]);

	const switchTo = (angle: number) => {
		if (angle >= angles.length) return;
		const time = editor.playback.getCurrentTime();
		setCuts((list) => [...list.filter((c) => Math.abs(c.time - time) > TICKS_PER_SECOND / 30), { time, angle }]);
		setLive(angle);
	};

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const index = KEYS.indexOf(event.key);
			if (index >= 0) {
				event.preventDefault();
				event.stopPropagation();
				switchTo(index);
			} else if (event.key === " ") {
				event.preventDefault();
				event.stopPropagation();
				editor.playback.toggle();
			}
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	});

	const apply = () => {
		const before = editor.scenes.getActiveScene().tracks;
		try {
			const after = buildMulticamTracks({ tracks: before, angleIds, cuts, soundFrom, newId: generateUUID });
			const command = new TracksSnapshotCommand({ before, after });
			command.label = "Multicam";
			editor.command.execute({ command });
			const segments = programSegments(cuts, range).length;
			toast.success(`Multicam edit made (${segments} shots)`, {
				description: "A new “Multicam” track sits on top; the original angles are hidden underneath.",
			});
			onClose();
		} catch (error) {
			toast.error("Couldn't make the multicam edit", { description: error instanceof Error ? error.message : undefined });
		}
	};

	const segments = programSegments(cuts, range);
	const length = range.end - range.start;

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-w-5xl" data-multicam-dialog>
				<DialogHeader>
					<DialogTitle>Multicam</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-3">
					<p className="text-muted-foreground text-xs">
						Play, then press 1–4 (or click a picture) to cut to that camera. Space plays and pauses.
					</p>
					<div className={cn("grid gap-2", angles.length > 2 ? "grid-cols-2" : "grid-cols-2")}>
						{angles.map((angle, i) => {
							const asset = assets.find((a) => a.id === angle.mediaId);
							return (
								<button
									key={angle.id}
									type="button"
									onClick={() => switchTo(i)}
									className={cn(
										"relative overflow-hidden rounded-md border-4 bg-black",
										live === i ? "border-red-500" : "border-transparent hover:border-border",
									)}
								>
									{asset?.url ? (
										<video
											ref={(el) => {
												videos.current[i] = el;
											}}
											src={asset.url}
											muted
											playsInline
											preload="auto"
											className="aspect-video w-full object-contain"
										/>
									) : (
										<div className="aspect-video w-full" />
									)}
									<span className="absolute top-1 left-1 rounded bg-black/70 px-1.5 text-xs text-white">
										{`${i + 1} · ${angle.name}`}
									</span>
									{live === i && (
										<span className="absolute top-1 right-1 rounded bg-red-600 px-1.5 text-xs font-semibold text-white">
											LIVE
										</span>
									)}
								</button>
							);
						})}
					</div>
					{/* The cut list as a strip. */}
					<div className="bg-muted relative h-5 w-full overflow-hidden rounded" aria-label="Shots">
						{segments.map((s) => (
							<div
								key={`${s.start}-${s.angle}`}
								className="absolute top-0 h-full border-e border-black/30 text-center text-[10px] leading-5 text-white"
								style={{
									left: `${((s.start - range.start) / length) * 100}%`,
									width: `${((s.end - s.start) / length) * 100}%`,
									background: ["#2563eb", "#16a34a", "#d97706", "#9333ea"][s.angle % 4],
								}}
							>
								{s.angle + 1}
							</div>
						))}
						<div className="absolute top-0 h-full w-0.5 bg-white" style={{ left: `${((now - range.start) / length) * 100}%` }} />
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Button size="sm" variant="outline" onClick={() => editor.playback.toggle()}>
							{playing ? "Pause" : "Play"}
						</Button>
						<Button size="sm" variant="outline" onClick={() => editor.playback.seek({ time: range.start as MediaTime })}>
							Back to start
						</Button>
						<Button size="sm" variant="outline" disabled={cuts.length === 0} onClick={() => setCuts([])}>
							Clear cuts
						</Button>
						<span className="text-muted-foreground text-xs tabular-nums" dir="ltr">
							{clock(now - range.start)}
						</span>
						<span className="text-muted-foreground ms-auto text-xs">Sound from</span>
						<select
							className="bg-background rounded-md border px-2 py-1 text-xs"
							value={soundFrom === null ? "all" : String(soundFrom)}
							onChange={(e) => setSoundFrom(e.target.value === "all" ? null : Number(e.target.value))}
						>
							<option value="all">All cameras (as now)</option>
							{angles.map((angle, i) => (
								<option key={angle.id} value={i}>{`Camera ${i + 1}`}</option>
							))}
						</select>
					</div>
				</DialogBody>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						Cancel
					</Button>
					<Button onClick={apply}>{`Make the edit (${segments.length} shots)`}</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
