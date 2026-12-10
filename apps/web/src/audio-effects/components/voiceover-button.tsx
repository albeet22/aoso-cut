// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { getAndroid } from "@/android/bridge";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { Mic01Icon, StopIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, type MediaTime } from "@/wasm";
import { startVoiceover, type VoiceoverSession } from "@/audio-effects/voiceover";
import { cn } from "@/utils/ui";

export function formatSeconds(seconds: number): string {
	const s = Math.floor(seconds);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Records the microphone while the timeline plays, then places the take at the playhead. */
export function useVoiceover() {
	const editor = useEditor();
	const [state, setState] = useState<"idle" | "starting" | "recording" | "saving">("idle");
	const [elapsed, setElapsed] = useState(0);
	const [level, setLevel] = useState(0);
	const session = useRef<VoiceoverSession | null>(null);
	const startTime = useRef<MediaTime | null>(null);
	const startedAt = useRef(0);

	useEffect(() => {
		if (state !== "recording") return;
		let frame = 0;
		const tick = () => {
			setElapsed((performance.now() - startedAt.current) / 1000);
			setLevel(session.current?.level() ?? 0);
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [state]);

	useEffect(() => () => session.current?.cancel(), []);

	const start = async () => {
		setState("starting");
		try {
			const count = editor.media.getAssets().filter((a) => a.name.startsWith("Voiceover")).length;
			session.current = await startVoiceover({ name: `Voiceover ${count + 1}` });
			startTime.current = editor.playback.getCurrentTime();
			startedAt.current = performance.now();
			setElapsed(0);
			setState("recording");
			if (!editor.playback.getIsPlaying()) editor.playback.play();
		} catch (error) {
			console.error("Microphone unavailable:", error);
			session.current = null;
			setState("idle");
			toast.error("Couldn't use the microphone", {
				description: getAndroid()
					? "Allow AOSO CUT to use the microphone (Android Settings › Apps › AOSO CUT › Permissions)."
					: "Check that a microphone is connected and that Windows allows apps to use it (Settings › Privacy › Microphone).",
			});
		}
	};

	const stop = async () => {
		const current = session.current;
		if (!current) return;
		setState("saving");
		if (editor.playback.getIsPlaying()) editor.playback.pause();
		try {
			const take = await current.stop();
			session.current = null;
			if (!take) {
				toast.info("Recording too short");
				return;
			}
			const [processed] = await processMediaAssets({ files: [take.file] });
			if (!processed) throw new Error("Could not read the recording");
			const asset = await editor.media.addMediaAsset({
				projectId: editor.project.getActive().metadata.id,
				asset: { ...processed, duration: processed.duration ?? take.seconds },
			});
			if (!asset) throw new Error("Could not save the recording");
			const element = buildElementFromMedia({
				mediaId: asset.id,
				mediaType: "audio",
				name: asset.name,
				duration: mediaTimeFromSeconds({ seconds: take.seconds }),
				startTime: startTime.current ?? editor.playback.getCurrentTime(),
			});
			editor.timeline.insertElement({
				element,
				placement: { mode: "auto", trackType: "audio" },
			});
			toast.success(`${asset.name.replace(/\.wav$/, "")} added`, {
				description: "Select it to add a voice effect in the Audio tab.",
			});
		} catch (error) {
			console.error("Voiceover failed:", error);
			toast.error("Couldn't save the voiceover", {
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setState("idle");
		}
	};

	return { state, elapsed, level, start, stop };
}

export function VoiceoverButton() {
	const { state, elapsed, level, start, stop } = useVoiceover();
	const recording = state === "recording";
	return (
		<Button
			variant={recording ? "destructive" : "text"}
			size={recording ? "sm" : "icon"}
			disabled={state === "starting" || state === "saving"}
			onClick={(event) => {
				event.stopPropagation();
				void (recording ? stop() : start());
			}}
			title={recording ? "Stop recording" : "Record voiceover"}
			aria-label={recording ? "Stop recording" : "Record voiceover"}
			className={cn("rounded-sm", recording && "gap-1.5 px-2")}
		>
			<HugeiconsIcon icon={recording ? StopIcon : Mic01Icon} />
			{recording && (
				<>
					<span className="font-mono text-xs tabular-nums">{formatSeconds(elapsed)}</span>
					<span className="bg-background/40 relative h-2 w-8 overflow-hidden rounded-full">
						<span
							className="absolute inset-y-0 left-0 bg-white"
							style={{ width: `${Math.round(level * 100)}%` }}
						/>
					</span>
				</>
			)}
		</Button>
	);
}
