// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { encodeWav } from "@/audio-effects/voiceover";
import { mediaTimeFromSeconds, TICKS_PER_SECOND, ZERO_MEDIA_TIME } from "@/wasm";
import { generateMusic, MUSIC_MOODS, MUSIC_RATE, type MusicMood } from "@/music/generator";
import { cn } from "@/utils/ui";

const PREVIEW_SECONDS = 20;

/** Let the toast paint before the busy work starts. */
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 40));

/** Background music made by the app for this video: free and offline. */
export function MusicView() {
	const editor = useEditor();
	const projectSeconds = useEditor((e) => e.timeline.getTotalDuration()) / TICKS_PER_SECOND;
	const [mood, setMood] = useState<MusicMood>("lofi");
	const [seed, setSeed] = useState(1);
	const [length, setLength] = useState<number | null>(null);
	const [playing, setPlaying] = useState(false);
	const [busy, setBusy] = useState(false);
	const ctx = useRef<AudioContext | null>(null);
	const node = useRef<AudioBufferSourceNode | null>(null);

	const fit = projectSeconds >= 3 ? Math.round(projectSeconds) : 30;
	const seconds = Math.max(5, Math.min(300, length ?? fit));

	const stop = () => {
		node.current?.stop();
		node.current = null;
		setPlaying(false);
	};

	useEffect(
		() => () => {
			node.current?.stop();
			void ctx.current?.close().catch(() => {});
		},
		[],
	);

	const preview = async () => {
		if (playing) {
			stop();
			return;
		}
		setBusy(true);
		await nextFrame();
		try {
			const channels = generateMusic({ mood, seconds: Math.min(PREVIEW_SECONDS, seconds), seed });
			ctx.current ??= new AudioContext();
			const buffer = ctx.current.createBuffer(2, channels[0].length, MUSIC_RATE);
			channels.forEach((data, c) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, c));
			const source = ctx.current.createBufferSource();
			source.buffer = buffer;
			source.connect(ctx.current.destination);
			source.onended = () => {
				if (node.current === source) {
					node.current = null;
					setPlaying(false);
				}
			};
			source.start();
			node.current = source;
			setPlaying(true);
		} finally {
			setBusy(false);
		}
	};

	const add = async () => {
		stop();
		setBusy(true);
		const name = MUSIC_MOODS.find((m) => m.id === mood)?.name ?? "Music";
		const toastId = toast.loading(`Composing ${name}…`);
		await nextFrame();
		try {
			const channels = generateMusic({ mood, seconds, seed });
			const file = new File([encodeWav(channels, MUSIC_RATE)], `${name} ${seed}.wav`, { type: "audio/wav" });
			const [processed] = await processMediaAssets({ files: [file] });
			if (!processed) throw new Error("Could not prepare the music");
			const asset = await editor.media.addMediaAsset({
				projectId: editor.project.getActive().metadata.id,
				asset: { ...processed, duration: processed.duration ?? seconds },
			});
			if (!asset) throw new Error("Could not save the music");
			editor.timeline.insertElement({
				element: buildElementFromMedia({
					mediaId: asset.id,
					mediaType: "audio",
					name: `${name} ${seed}`,
					duration: mediaTimeFromSeconds({ seconds }),
					startTime: ZERO_MEDIA_TIME,
				}),
				placement: { mode: "auto", trackType: "audio" },
			});
			toast.success(`${name} added`, {
				id: toastId,
				description: "Tip: turn on Auto ducking in its Audio tab so it gets quieter under voices.",
			});
		} catch (error) {
			toast.error("Couldn't make the music", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<ScrollArea className="min-h-0 flex-1">
			<div className="flex flex-col gap-3 pb-4">
				<p className="text-muted-foreground text-xs">
					Composed by AOSO CUT for your video: free to use anywhere, no internet needed. Shuffle for a new piece.
				</p>
				<div className="flex flex-col gap-1.5">
					{MUSIC_MOODS.map((m) => (
						<button
							key={m.id}
							type="button"
							aria-pressed={mood === m.id}
							onClick={() => {
								stop();
								setMood(m.id);
							}}
							className={cn(
								"flex flex-col items-start rounded-md border px-2.5 py-2 text-start",
								mood === m.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
							)}
						>
							<span className="text-sm">{m.name}</span>
							<span className="text-xs font-normal opacity-65">{m.hint}</span>
						</button>
					))}
				</div>
				<div className="flex flex-col gap-1.5">
					<div className="flex items-center justify-between text-xs">
						<span className="text-muted-foreground">Length</span>
						<span dir="ltr">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</span>
					</div>
					<Slider
						value={[seconds]}
						min={5}
						max={300}
						step={1}
						aria-label="Length"
						onValueChange={([v]) => setLength(v)}
					/>
					{length !== null && projectSeconds >= 3 && (
						<button type="button" className="text-primary self-start text-xs underline" onClick={() => setLength(null)}>
							Match the video length
						</button>
					)}
				</div>
				<div className="grid grid-cols-2 gap-2">
					<Button size="sm" variant="outline" disabled={busy} onClick={() => void preview()}>
						<HugeiconsIcon icon={playing ? PauseIcon : PlayIcon} size={14} />
						{playing ? "Stop" : "Preview"}
					</Button>
					<Button
						size="sm"
						variant="outline"
						disabled={busy}
						onClick={() => {
							stop();
							setSeed((s) => s + 1);
						}}
					>
						Shuffle
					</Button>
				</div>
				<Button size="sm" disabled={busy} onClick={() => void add()}>
					Add to timeline
				</Button>
			</div>
		</ScrollArea>
	);
}
