// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useEditor } from "@/editor/use-editor";
import { applyCaptionStyle, captionsOnTrack, useCaptionStyle } from "@/subtitles/caption-style";
import { insertCaptionChunksAsTextTrack } from "@/subtitles/insert";
import type { SubtitleCue, SubtitleStyleOverrides } from "@/subtitles/types";
import { DEFAULT_KARAOKE_COLOR } from "@/text/reveal";
import { cn } from "@/utils/ui";
import { type CaptionLength, groupWords } from "./group";
import { CAPTION_LANGUAGES, CAPTION_MODELS, type CaptionLanguage, type CaptionModelId } from "./models";
import {
	type CaptionProgress,
	canUseGpu,
	cancelCaptions,
	deleteDownloadedModels,
	downloadedModelsSize,
	selectedSoundIds,
	transcribeTimeline,
} from "./transcribe";

type Look = "classic" | "bold" | "yellow" | "karaoke";

const LOOKS: Array<{ id: Look; label: string; style: SubtitleStyleOverrides }> = [
	{ id: "classic", label: "Classic", style: { color: "#ffffff", background: { enabled: true, color: "rgba(0,0,0,0.6)" } } },
	{ id: "bold", label: "Bold", style: { color: "#ffffff", fontWeight: "bold", fontSize: 7, background: { enabled: false, color: "#000000" } } },
	{ id: "yellow", label: "Yellow", style: { color: "#ffd400", fontWeight: "bold", fontSize: 7, background: { enabled: false, color: "#000000" } } },
	{ id: "karaoke", label: "Karaoke", style: { color: "#ffffff", fontWeight: "bold", fontSize: 7, background: { enabled: false, color: "#000000" } } },
];

const LENGTHS: Array<{ id: CaptionLength; label: string }> = [
	{ id: 1, label: "1 word" },
	{ id: 3, label: "3 words" },
	{ id: "sentence", label: "Sentence" },
];

const KEY = "aoso-auto-captions";

export interface Choices {
	/** Use the computer's graphics card when it has one. */
	gpu: boolean;
	language: CaptionLanguage;
	model: CaptionModelId;
	length: CaptionLength;
	look: Look;
}

/** What was chosen last time (shared by every tool that listens to speech). */
export function speechChoices(): Choices {
	const fallback: Choices = { gpu: true, language: "arabic", model: "accurate", length: 3, look: "bold" };
	try {
		return { ...fallback, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Choices>) };
	} catch {
		return fallback;
	}
}

export function progressText(progress: CaptionProgress): { text: string; value: number | null } {
	switch (progress.step) {
		case "preparing":
			return { text: "Preparing the sound…", value: null };
		case "download": {
			const mb = (n: number) => Math.round(n / 1_048_576);
			return {
				text: `Downloading the speech model (once): ${mb(progress.loaded)} of ${mb(progress.total)} MB`,
				value: (progress.loaded / Math.max(1, progress.total)) * 100,
			};
		}
		case "loading":
			return {
				text: progress.device === "webgpu" ? "Starting the speech model on the graphics card…" : "Starting the speech model…",
				value: null,
			};
		case "listening":
			return {
				text: `Listening… part ${progress.done + 1} of ${progress.total}`,
				value: (progress.done / Math.max(1, progress.total)) * 100,
			};
	}
}

export function rememberSpeechChoices(patch: Partial<Choices>): Choices {
	const next = { ...speechChoices(), ...patch };
	try {
		localStorage.setItem(KEY, JSON.stringify(next));
	} catch {
		// Remembered for now only.
	}
	return next;
}

/** "Auto captions": speech to captions on this device. */
export function AutoCaptionsSection() {
	const editor = useEditor();
	const [choices, setChoices] = useState<Choices>(speechChoices);
	const [progress, setProgress] = useState<CaptionProgress | null>(null);
	const [stored, setStored] = useState(0);
	const selected = useEditor((e) => selectedSoundIds(e).length);
	const [onlySelected, setOnlySelected] = useState(false);
	const cancelled = useRef(false);
	const [hasGpu, setHasGpu] = useState(false);
	useEffect(() => {
		void canUseGpu().then(setHasGpu);
	}, []);
	const useGpu = hasGpu && choices.gpu;

	useEffect(() => {
		void downloadedModelsSize().then(setStored);
	}, [progress]);

	const choose = (patch: Partial<Choices>) => {
		setChoices(rememberSpeechChoices(patch));
	};

	const run = async () => {
		cancelled.current = false;
		setProgress({ step: "preparing" });
		try {
			const words = await transcribeTimeline({
				editor,
				model: choices.model,
				language: choices.language,
				clipIds: onlySelected ? selectedSoundIds(editor) : [],
				device: useGpu ? "webgpu" : "wasm",
				onProgress: setProgress,
			});
			const look = LOOKS.find((l) => l.id === choices.look) ?? LOOKS[0];
			const captions: SubtitleCue[] = groupWords(words, choices.length).map((chunk) => ({
				...chunk,
				style: { ...look.style, placement: { verticalAlign: "bottom", marginVerticalRatio: 0.12 } },
			}));
			if (captions.length === 0) {
				toast.info("No speech was found", { description: "Try another language, or the Accurate model." });
				return;
			}
			const trackId = insertCaptionChunksAsTextTrack({ editor, captions });
			// Then the font, style and animations chosen in "Caption style".
			if (trackId) await applyCaptionStyle(editor, captionsOnTrack(editor, trackId), useCaptionStyle.getState().style);
			if (trackId && choices.look === "karaoke" && !useCaptionStyle.getState().style.letters && !useCaptionStyle.getState().style.reveal) {
				const track = editor.timeline.getTrackById({ trackId });
				editor.timeline.updateElements({
					updates: (track?.elements ?? []).map((element) => ({
						trackId,
						elementId: element.id,
						patch: { textReveal: { type: "karaoke", color: DEFAULT_KARAOKE_COLOR } },
					})),
				});
			}
			toast.success(`${captions.length} captions added`, { description: "Tap a caption to fix a word or change its style." });
		} catch (error) {
			if (cancelled.current) return;
			toast.error("Couldn't make captions", {
				description: error instanceof Error ? friendlySpeechError(error.message) : String(error),
			});
		} finally {
			setProgress(null);
		}
	};

	const busy = progress !== null;
	const status = progress ? progressText(progress) : null;
	const model = CAPTION_MODELS.find((m) => m.id === choices.model) ?? CAPTION_MODELS[0];

	return (
		<div className="from-primary/15 flex flex-col gap-3 rounded-xl border bg-gradient-to-br to-transparent p-3" data-auto-captions>
			<div className="flex flex-col gap-0.5">
				<span className="text-sm font-semibold">Auto captions</span>
				<span className="text-muted-foreground text-xs">
					Turns the speech in your video into captions. Works on this device: nothing is uploaded.
				</span>
			</div>

			<Chips label="Spoken language" value={choices.language} options={CAPTION_LANGUAGES} onChange={(language) => choose({ language })} disabled={busy} />
			<Chips
				label="Speech model"
				value={choices.model}
				options={CAPTION_MODELS.map((m) => ({ id: m.id, label: `${m.label} · ${useGpu ? m.gpuSize : m.size} MB` }))}
				onChange={(id) => choose({ model: id })}
				disabled={busy}
			/>
			<span className="text-muted-foreground -mt-2 text-xs">{model.hint}</span>
			{hasGpu && (
				<label className="flex items-start gap-2 text-xs" data-auto-captions-gpu>
					<input type="checkbox" className="mt-0.5" checked={choices.gpu} onChange={(e) => choose({ gpu: e.target.checked })} disabled={busy} />
					<span className="flex flex-col gap-0.5">
						<span>Use the graphics card (much faster)</span>
						<span className="text-muted-foreground">Needs a bigger download. If the card can't run it, the processor is used instead.</span>
					</span>
				</label>
			)}
			<Chips label="Words per caption" value={choices.length} options={LENGTHS} onChange={(length) => choose({ length })} disabled={busy} />
			<Chips label="Look" value={choices.look} options={LOOKS} onChange={(look) => choose({ look })} disabled={busy} />

			{selected > 0 && (
				<label className="flex items-center gap-2 text-xs">
					<input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} disabled={busy} />
					Only the selected clip's sound
				</label>
			)}

			{status ? (
				<div className="flex flex-col gap-2" data-auto-captions-progress>
					<span className="text-xs">{status.text}</span>
					{status.value !== null ? <Progress value={status.value} /> : <Progress value={100} className="animate-pulse" />}
					<Button variant="outline" size="sm" onClick={() => {
							cancelled.current = true;
							cancelCaptions();
							setProgress(null);
						}}>
						Cancel
					</Button>
				</div>
			) : (
				<Button className="h-11 w-full text-base" onClick={() => void run()} data-auto-captions-start>
					Generate captions
				</Button>
			)}

			<span className="text-muted-foreground text-xs">
				The first time, the model is downloaded (Wi-Fi recommended). After that it works offline.
			</span>
			{stored > 0 && !busy && (
				<button
					type="button"
					className="text-muted-foreground self-start text-xs underline"
					onClick={() => void deleteDownloadedModels().then(() => setStored(0))}
				>
					{`Delete downloaded speech models (${Math.max(1, Math.round(stored / 1_048_576))} MB)`}
				</button>
			)}
		</div>
	);
}

export function friendlySpeechError(message: string): string {
	if (/\b(429|503)\b/.test(message)) return "The model download server is busy right now. Wait a few minutes and try again.";
	if (/fetch|network|Failed to load|NetworkError/i.test(message)) return "The speech model couldn't be downloaded. Check the internet connection and try again.";
	if (/memory|allocation|OOM/i.test(message)) return "Not enough memory. Try the Fast model, or caption a shorter part.";
	return message;
}

export function Chips<T extends string | number>({
	label,
	value,
	options,
	onChange,
	disabled,
}: {
	label: string;
	value: T;
	options: Array<{ id: T; label: string }>;
	onChange: (value: T) => void;
	disabled?: boolean;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<span className="text-muted-foreground text-xs">{label}</span>
			<div className="flex flex-wrap gap-1.5">
				{options.map((option) => (
					<button
						key={String(option.id)}
						type="button"
						disabled={disabled}
						aria-pressed={value === option.id}
						onClick={() => onChange(option.id)}
						className={cn(
							"rounded-full border px-3 py-1.5 text-xs disabled:opacity-50",
							value === option.id ? "border-primary bg-primary/15 text-primary" : "border-border",
						)}
					>
						{option.label}
					</button>
				))}
			</div>
		</div>
	);
}
