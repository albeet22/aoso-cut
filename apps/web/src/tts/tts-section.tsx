// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { encodeWav } from "@/audio-effects/voiceover";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { MediaTime } from "@/wasm";
import { cn } from "@/utils/ui";
import { placeSpeech } from "./place";
import { TTS_DOWNLOAD_MB, TTS_LICENSE_URL } from "./source";
import {
	type Speech,
	type TtsProgress,
	canUseGpuForSpeech,
	cancelSpeech,
	deleteDownloadedSpeech,
	downloadedSpeechSize,
	synthesize,
} from "./speak";
import { TTS_LANGUAGES, TTS_VOICES, type TtsLanguage, type TtsVoice, detectTtsLanguage } from "./text";
import { useTtsDraft } from "./draft";
import { getLanguage } from "@/i18n/language";

const KEY = "aoso-tts";
const AGREED_KEY = "aoso-tts-agreed";

const SPEEDS = [
	{ id: 0.85, label: "Slow" },
	{ id: 1.05, label: "Normal" },
	{ id: 1.25, label: "Fast" },
];

const QUALITIES = [
	{ id: 5, label: "Quick" },
	{ id: 8, label: "Best" },
];

interface Choices {
	language: TtsLanguage | "auto";
	voice: TtsVoice;
	speed: number;
	steps: number;
	captions: boolean;
	gpu: boolean;
}

const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 820px)").matches;

function defaults(): Choices {
	const fallback: Choices = { language: "auto", voice: "M1", speed: 1.05, steps: isPhone() ? 5 : 8, captions: false, gpu: true };
	try {
		return { ...fallback, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Choices>) };
	} catch {
		return fallback;
	}
}

function agreedBefore(): boolean {
	try {
		return localStorage.getItem(AGREED_KEY) === "1";
	} catch {
		return false;
	}
}

function progressText(progress: TtsProgress): { text: string; value: number | null } {
	switch (progress.step) {
		case "download": {
			const mb = (n: number) => Math.round(n / 1_048_576);
			return {
				text: `Downloading the voice model (once): ${mb(progress.loaded)} of ${mb(progress.total)} MB`,
				value: (progress.loaded / Math.max(1, progress.total)) * 100,
			};
		}
		case "loading":
			return {
				text: progress.device === "webgpu" ? "Starting the voice model on the graphics card…" : "Starting the voice model…",
				value: null,
			};
		case "speaking":
			return { text: "Making the voice…", value: (progress.done / Math.max(1, progress.total)) * 100 };
	}
}

function friendly(message: string): string {
	if (/fetch|network|Failed to load|NetworkError|HTTP/i.test(message)) return "The voice model couldn't be downloaded. Check the internet connection and try again.";
	if (/memory|allocation|OOM|Aborted/i.test(message)) return "Not enough memory. Close other apps, or try a shorter text.";
	return message;
}

/** Text of the selected text clips, in timeline order, and where the first one starts. */
function selectedText(editor: EditorCore): { text: string; start: MediaTime } | null {
	const texts = editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.map(({ element }) => element)
		.filter((element) => element.type === "text")
		.sort((a, b) => a.startTime - b.startTime);
	if (texts.length === 0) return null;
	const text = texts
		.map((element) => String((element.params as { content?: unknown }).content ?? "").trim())
		.filter(Boolean)
		.join("\n");
	return text ? { text, start: texts[0].startTime } : null;
}

/** "Text to speech": a voice for your text, made on this device. */
export function TextToSpeechSection() {
	const editor = useEditor();
	const draft = useTtsDraft();
	const [choices, setChoices] = useState<Choices>(defaults);
	const [text, setText] = useState(draft.text);
	const [startAt, setStartAt] = useState<MediaTime | null>(draft.start);
	const [agreed, setAgreed] = useState(agreedBefore);
	const [progress, setProgress] = useState<TtsProgress | null>(null);
	const [made, setMade] = useState<{ key: string; speech: Speech; url: string } | null>(null);
	const [stored, setStored] = useState(0);
	const [hasGpu, setHasGpu] = useState(false);
	const [playing, setPlaying] = useState(false);
	const audioRef = useRef<HTMLAudioElement | null>(null);
	const cancelled = useRef(false);
	const hasSelection = useEditor((e) => selectedText(e) !== null);

	// Text sent here from a text clip ("Read aloud").
	useEffect(() => {
		if (draft.text) {
			setText(draft.text);
			setStartAt(draft.start);
			useTtsDraft.getState().clear();
		}
	}, [draft.text, draft.start]);

	useEffect(() => {
		if (!isPhone()) void canUseGpuForSpeech().then(setHasGpu);
	}, []);
	useEffect(() => {
		void downloadedSpeechSize().then(setStored);
	}, [progress]);
	// A new voice replaces the old one: free the old one's sound.
	useEffect(() => () => {
		if (made) URL.revokeObjectURL(made.url);
	}, [made]);
	useEffect(() => () => audioRef.current?.pause(), []);

	const choose = (patch: Partial<Choices>) => {
		const next = { ...choices, ...patch };
		setChoices(next);
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {
			// Remembered for now only.
		}
	};

	// With nothing written yet, "Detect" shows the app's own language.
	const language: TtsLanguage =
		choices.language !== "auto" ? choices.language : text.trim() ? detectTtsLanguage(text) : getLanguage() === "ar" ? "ar" : "en";
	const key = useMemo(
		() => JSON.stringify([text.trim(), language, choices.voice, choices.speed, choices.steps]),
		[text, language, choices.voice, choices.speed, choices.steps],
	);
	const device = hasGpu && choices.gpu ? "webgpu" : "wasm";

	const make = async (): Promise<{ speech: Speech; url: string } | null> => {
		if (made?.key === key) return made;
		cancelled.current = false;
		setProgress({ step: "speaking", done: 0, total: 1 });
		try {
			const speech = await synthesize({
				text,
				lang: language,
				voice: choices.voice,
				speed: choices.speed,
				steps: choices.steps,
				device,
				onProgress: setProgress,
			});
			if (speech.audio.length === 0) throw new Error("There was nothing to say. Write some words first.");
			const url = URL.createObjectURL(encodeWav([speech.audio], speech.sampleRate));
			setMade({ key, speech, url });
			return { speech, url };
		} catch (error) {
			if (!cancelled.current) {
				toast.error("Couldn't make the voice", { description: friendly(error instanceof Error ? error.message : String(error)) });
			}
			return null;
		} finally {
			setProgress(null);
		}
	};

	const listen = async () => {
		if (playing) {
			audioRef.current?.pause();
			return;
		}
		const result = await make();
		if (!result) return;
		audioRef.current?.pause();
		const audio = new Audio(result.url);
		audioRef.current = audio;
		audio.onended = () => setPlaying(false);
		audio.onpause = () => setPlaying(false);
		setPlaying(true);
		void audio.play().catch(() => setPlaying(false));
	};

	const add = async () => {
		const result = await make();
		if (!result) return;
		try {
			const name = await placeSpeech({
				editor,
				speech: result.speech,
				text,
				startTime: startAt ?? editor.playback.getCurrentTime(),
				captions: choices.captions,
			});
			toast.success(`${name} added`, {
				description: choices.captions ? "The voice and its captions are on the timeline." : "The voice is on the timeline at the playhead.",
			});
			setStartAt(null);
		} catch (error) {
			toast.error("Couldn't add the voice", { description: error instanceof Error ? error.message : undefined });
		}
	};

	const busy = progress !== null;
	const status = progress ? progressText(progress) : null;
	const empty = text.trim().length === 0;

	return (
		<div className="from-primary/15 flex flex-col gap-3 rounded-xl border bg-gradient-to-br to-transparent p-3" data-tts>
			<div className="flex flex-col gap-0.5">
				<span className="text-sm font-semibold">Text to speech</span>
				<span className="text-muted-foreground text-xs">
					Turns your text into a voice. Works on this device: nothing is uploaded.
				</span>
			</div>

			<textarea
				value={text}
				onChange={(event) => setText(event.target.value)}
				dir="auto"
				rows={4}
				maxLength={5000}
				disabled={busy}
				placeholder="Write what the voice should say…"
				aria-label="Text to speak"
				className="bg-background focus-visible:ring-ring min-h-[96px] w-full resize-y rounded-lg border p-2.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
				data-tts-text
			/>
			{hasSelection && (
				<Button
					variant="outline"
					size="sm"
					disabled={busy}
					onClick={() => {
						const picked = selectedText(editor);
						if (!picked) return;
						setText(picked.text);
						setStartAt(picked.start);
					}}
				>
					Use the selected text
				</Button>
			)}

			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Language</span>
				<select
					value={choices.language}
					onChange={(event) => choose({ language: event.target.value as Choices["language"] })}
					disabled={busy}
					aria-label="Language"
					className="bg-background h-9 rounded-lg border px-2 text-sm"
				>
					<option value="auto">{`Detect (${TTS_LANGUAGES.find((l) => l.id === language)?.label ?? "English"})`}</option>
					{TTS_LANGUAGES.map((l) => (
						<option key={l.id} value={l.id}>
							{l.label}
						</option>
					))}
				</select>
			</div>

			<Chips label="Speaker" value={choices.voice} options={[...TTS_VOICES]} onChange={(voice) => choose({ voice })} disabled={busy} />
			<Chips label="Speed" value={choices.speed} options={SPEEDS} onChange={(speed) => choose({ speed })} disabled={busy} />
			<Chips label="Quality" value={choices.steps} options={QUALITIES} onChange={(steps) => choose({ steps })} disabled={busy} />

			<label className="flex items-center gap-2 text-xs">
				<input type="checkbox" checked={choices.captions} onChange={(e) => choose({ captions: e.target.checked })} disabled={busy} />
				Add captions for it too
			</label>
			{hasGpu && (
				<label className="flex items-start gap-2 text-xs">
					<input type="checkbox" className="mt-0.5" checked={choices.gpu} onChange={(e) => choose({ gpu: e.target.checked })} disabled={busy} />
					<span className="flex flex-col gap-0.5">
						<span>Use the graphics card (much faster)</span>
						<span className="text-muted-foreground">If the card can't run it, the processor is used instead.</span>
					</span>
				</label>
			)}

			{!agreed ? (
				<div className="bg-muted/60 flex flex-col gap-2 rounded-lg p-2.5 text-xs" data-tts-agreement>
					<span className="font-medium">Before the first use</span>
					<span className="text-muted-foreground">
						The voices come from Supertonic 3 by Supertone Inc., under the OpenRAIL-M licence. By using them you agree to its
						use restrictions: don't use them to impersonate anyone without their consent, or to deceive, harass or harm people,
						and say that the voice is computer-generated when you publish it.
					</span>
					<a href={TTS_LICENSE_URL} target="_blank" rel="noreferrer" className="text-primary self-start underline">
						Read the licence
					</a>
					<Button
						size="sm"
						onClick={() => {
							setAgreed(true);
							try {
								localStorage.setItem(AGREED_KEY, "1");
							} catch {
								// Asked again next time.
							}
						}}
						data-tts-agree
					>
						I agree
					</Button>
				</div>
			) : status ? (
				<div className="flex flex-col gap-2" data-tts-progress>
					<span className="text-xs">{status.text}</span>
					{status.value !== null ? <Progress value={status.value} /> : <Progress value={100} className="animate-pulse" />}
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							cancelled.current = true;
							cancelSpeech();
							setProgress(null);
						}}
					>
						Cancel
					</Button>
				</div>
			) : (
				<div className="flex gap-2">
					<Button variant="outline" className="h-11 flex-1" disabled={empty} onClick={() => void listen()} data-tts-listen>
						{playing ? "Stop" : "Listen"}
					</Button>
					<Button className="h-11 flex-[2] text-base" disabled={empty} onClick={() => void add()} data-tts-add>
						Add to timeline
					</Button>
				</div>
			)}

			<span className="text-muted-foreground text-xs">
				{`The first time, the voice model is downloaded (about ${TTS_DOWNLOAD_MB} MB, Wi-Fi recommended). After that it works offline.`}
			</span>
			{stored > 0 && !busy && (
				<button
					type="button"
					className="text-muted-foreground self-start text-xs underline"
					onClick={() => void deleteDownloadedSpeech().then(() => setStored(0))}
				>
					{`Delete the downloaded voice model (${Math.max(1, Math.round(stored / 1_048_576))} MB)`}
				</button>
			)}
		</div>
	);
}

function Chips<T extends string | number>({
	label,
	value,
	options,
	onChange,
	disabled,
}: {
	label: string;
	value: T;
	options: ReadonlyArray<{ id: T; label: string }>;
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
