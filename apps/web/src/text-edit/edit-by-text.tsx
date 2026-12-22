// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { PlayIcon, Scissor01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { toast } from "sonner";
import {
	Chips,
	type Choices,
	friendlySpeechError,
	progressText,
	rememberSpeechChoices,
	speechChoices,
} from "@/auto-captions/auto-captions-section";
import { CAPTION_LANGUAGES, CAPTION_MODELS } from "@/auto-captions/models";
import { type CaptionProgress, canUseGpu, cancelCaptions } from "@/auto-captions/transcribe";
import { groupWords } from "@/auto-captions/group";
import { TracksSnapshotCommand } from "@/commands/timeline";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useEditor } from "@/editor/use-editor";
import { applyCaptionStyle, captionsOnTrack, useCaptionStyle } from "@/subtitles/caption-style";
import { insertCaptionChunksAsTextTrack } from "@/subtitles/insert";
import type { SceneTracks, TimelineElement } from "@/timeline";
import { cn } from "@/utils/ui";
import { roundMediaTime, TICKS_PER_SECOND } from "@/wasm";
import { clipsToHear, partsToHear, writeOutSpeech } from "./listen";
import { useTranscripts } from "./store";
import { cutOutOfTimeline, cutsFor, readTimeline, speechClips, speechMediaId, type Token, toSentences } from "./transcript";

const secondsOf = (ranges: Array<[number, number]>) => ranges.reduce((sum, [a, b]) => sum + (b - a), 0) / TICKS_PER_SECOND;

/** The media files on the timeline (ids joined, so it only changes when they do). */
const mediaKey = (tracks: SceneTracks) =>
	[
		...new Set(
			[tracks.main, ...tracks.overlay, ...tracks.audio]
				.flatMap((track) => track.elements as TimelineElement[])
				.map(speechMediaId)
				.filter((id): id is string => id !== null),
		),
	]
		.sort()
		.join("|");

/** Cut the video by deleting words from what is said in it. */
export function EditByText() {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const files = mediaKey(tracks);
	const { transcripts, load } = useTranscripts();
	const [marked, setMarked] = useState<Set<string>>(new Set());
	const [progress, setProgress] = useState<CaptionProgress | null>(null);
	const [choices, setChoices] = useState<Choices>(speechChoices);
	const [hasGpu, setHasGpu] = useState(false);
	const cancelled = useRef(false);

	useEffect(() => {
		void load(files ? files.split("|") : []);
	}, [files, load]);
	useEffect(() => {
		void canUseGpu().then(setHasGpu);
	}, []);

	const tokens = useMemo(() => readTimeline(tracks, transcripts), [tracks, transcripts]);
	const sentences = useMemo(() => toSentences(tokens), [tokens]);
	const words = tokens.filter((t) => t.kind === "word");
	const fillers = words.filter((t) => t.filler);
	const pauses = tokens.filter((t) => t.kind === "pause");
	// Marks of words that are gone (cut, or undone) don't count.
	const live = useMemo(() => new Set(tokens.filter((t) => marked.has(t.id)).map((t) => t.id)), [tokens, marked]);
	const cuts = useMemo(() => cutsFor({ tokens, marked: live, tracks }), [tokens, live, tracks]);
	const isUnheard = useMemo(
		() => partsToHear(clipsToHear(editor, tracks), transcripts).length > 0,
		[editor, tracks, transcripts],
	);

	const mark = (ids: string[], on: boolean) =>
		setMarked((current) => {
			const next = new Set(current);
			for (const id of ids) {
				if (on) next.add(id);
				else next.delete(id);
			}
			return next;
		});
	const toggleAll = (list: Token[]) => mark(list.map((t) => t.id), !list.every((t) => live.has(t.id)));
	const playFrom = (time: number) => {
		editor.playback.seek({ time: roundMediaTime({ time }) });
		if (!editor.playback.getIsPlaying()) editor.playback.play();
	};

	const listen = async (again = false) => {
		cancelled.current = false;
		setProgress({ step: "preparing" });
		try {
			await writeOutSpeech({
				editor,
				model: choices.model,
				language: choices.language,
				device: hasGpu && choices.gpu ? "webgpu" : "wasm",
				again,
				onProgress: setProgress,
			});
			setMarked(new Set());
			const known = useTranscripts.getState().transcripts;
			if (readTimeline(editor.scenes.getActiveScene().tracks, known).length === 0) {
				toast.info("No speech was found", { description: "Try another language, or the Accurate model." });
			}
		} catch (error) {
			if (cancelled.current) return;
			toast.error("Couldn't write out the speech", {
				description: error instanceof Error ? friendlySpeechError(error.message) : String(error),
			});
		} finally {
			setProgress(null);
		}
	};

	const cut = () => {
		if (cuts.length === 0) return;
		const speaking = new Set(speechClips(tracks, transcripts).map((clip) => clip.id));
		const command = new TracksSnapshotCommand({
			before: tracks,
			after: cutOutOfTimeline({ tracks, ranges: cuts, speaking }),
		});
		command.label = "Edit by text";
		editor.selection.clearSelection();
		editor.command.execute({ command });
		setMarked(new Set());
		toast.success(`The video is ${secondsOf(cuts).toFixed(1)}s shorter`, {
			action: { label: "Undo", onClick: () => editor.command.undo() },
		});
	};

	const addCaptions = async () => {
		const spoken = words.map((t) => ({ text: t.text, start: t.start / TICKS_PER_SECOND, end: t.end / TICKS_PER_SECOND }));
		const captions = groupWords(spoken, choices.length).map((chunk) => ({
			...chunk,
			style: { fontWeight: "bold" as const, fontSize: 7, placement: { verticalAlign: "bottom" as const, marginVerticalRatio: 0.12 } },
		}));
		const trackId = insertCaptionChunksAsTextTrack({ editor, captions });
		if (!trackId) return;
		await applyCaptionStyle(editor, captionsOnTrack(editor, trackId), useCaptionStyle.getState().style);
		toast.success(`${captions.length} captions added`);
	};

	const status = progress ? progressText(progress) : null;
	const hasText = words.length > 0;

	return (
		<div className="flex flex-col gap-3" data-edit-by-text>
			<p className="text-muted-foreground text-xs">
				Tap the words you don't want, then cut: they go from the video too. Works on this device: nothing is uploaded.
			</p>

			{(!hasText || isUnheard) && !status && (
				<div className="from-primary/15 flex flex-col gap-3 rounded-xl border bg-gradient-to-br to-transparent p-3">
					<Chips
						label="Spoken language"
						value={choices.language}
						options={CAPTION_LANGUAGES}
						onChange={(language) => setChoices(rememberSpeechChoices({ language }))}
					/>
					<Chips
						label="Speech model"
						value={choices.model}
						options={CAPTION_MODELS.map((m) => ({ id: m.id, label: `${m.label} · ${hasGpu && choices.gpu ? m.gpuSize : m.size} MB` }))}
						onChange={(model) => setChoices(rememberSpeechChoices({ model }))}
					/>
					<Button className="h-11 w-full text-base" onClick={() => void listen()} data-text-edit-listen>
						{hasText ? "Write out the rest" : "Write out the speech"}
					</Button>
				</div>
			)}

			{status && (
				<div className="flex flex-col gap-2 rounded-xl border p-3" data-text-edit-progress>
					<span className="text-xs">{status.text}</span>
					{status.value !== null ? <Progress value={status.value} /> : <Progress value={100} className="animate-pulse" />}
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							cancelled.current = true;
							cancelCaptions();
							setProgress(null);
						}}
					>
						Cancel
					</Button>
				</div>
			)}

			{hasText && (
				<>
					<div className="flex flex-wrap gap-1.5">
						<QuickMark label={`Filler words (${fillers.length})`} list={fillers} live={live} onClick={() => toggleAll(fillers)} />
						<QuickMark label={`Pauses (${pauses.length})`} list={pauses} live={live} onClick={() => toggleAll(pauses)} />
						{live.size > 0 && (
							<button type="button" className="rounded-full border px-3 py-1.5 text-xs" onClick={() => setMarked(new Set())}>
								Clear marks
							</button>
						)}
					</div>

					<Transcript sentences={sentences} live={live} onMark={mark} onPlay={playFrom} />

					{live.size > 0 && (
						<div className="bg-background/95 sticky bottom-0 -mx-1 px-1 py-2 backdrop-blur">
							<Button className="h-11 w-full gap-2 text-base" onClick={cut} disabled={cuts.length === 0} data-text-edit-cut>
								<HugeiconsIcon icon={Scissor01Icon} className="size-5" />
								<span>{`Cut ${secondsOf(cuts).toFixed(1)}s from the video`}</span>
							</Button>
						</div>
					)}

					<div className="flex flex-col gap-2 border-t pt-3">
						<Button variant="outline" size="sm" onClick={() => void addCaptions()}>
							Add this text as captions
						</Button>
						{!status && (
							<button type="button" className="text-muted-foreground self-start text-xs underline" onClick={() => void listen(true)}>
								Listen again
							</button>
						)}
					</div>
				</>
			)}
		</div>
	);
}

function QuickMark({ label, list, live, onClick }: { label: string; list: Token[]; live: Set<string>; onClick: () => void }) {
	const on = list.length > 0 && list.every((t) => live.has(t.id));
	return (
		<button
			type="button"
			disabled={list.length === 0}
			aria-pressed={on}
			onClick={onClick}
			className={cn("rounded-full border px-3 py-1.5 text-xs disabled:opacity-50", on && "border-primary bg-primary/15 text-primary")}
		>
			{label}
		</button>
	);
}

/** The words. Tap one to mark it; with a mouse, drag over several. */
function Transcript({
	sentences,
	live,
	onMark,
	onPlay,
}: {
	sentences: Array<{ id: string; tokens: Token[] }>;
	live: Set<string>;
	onMark: (ids: string[], on: boolean) => void;
	onPlay: (time: number) => void;
}) {
	const boxRef = useRef<HTMLDivElement>(null);
	const painting = useRef<{ on: boolean; done: Set<string> } | null>(null);
	useSpokenWord(boxRef);

	useEffect(() => {
		const stop = () => {
			painting.current = null;
		};
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
		return () => {
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
	}, []);

	const paint = (id: string) => {
		const stroke = painting.current;
		if (!stroke || stroke.done.has(id)) return;
		stroke.done.add(id);
		onMark([id], stroke.on);
	};
	const start = (event: ReactPointerEvent, id: string) => {
		// Fingers scroll the text; they mark with a tap (onClick).
		if (event.pointerType !== "mouse" || event.button !== 0) return;
		event.preventDefault();
		painting.current = { on: !live.has(id), done: new Set() };
		paint(id);
	};

	return (
		<div ref={boxRef} className="flex flex-col gap-2 select-none" data-transcript>
			{sentences.map((sentence) => {
				const ids = sentence.tokens.map((t) => t.id);
				const allMarked = ids.every((id) => live.has(id));
				return (
					<div key={sentence.id} className="flex items-start gap-1" data-sentence>
						<button
							type="button"
							aria-label="Play from here"
							title="Play from here"
							className="text-muted-foreground hover:text-foreground flex size-8 shrink-0 items-center justify-center rounded-full"
							onClick={() => onPlay(sentence.tokens[0].start)}
						>
							<HugeiconsIcon icon={PlayIcon} className="size-4" />
						</button>
						<p className="min-w-0 flex-1 text-base leading-8" dir="auto" data-no-translate>
							{sentence.tokens.map((token) => (
								<span key={token.id}>
									<button
										type="button"
										data-word={token.id}
										data-start={token.start}
										data-end={token.end}
										data-marked={live.has(token.id) || undefined}
										aria-pressed={live.has(token.id)}
										onPointerDown={(event) => start(event, token.id)}
										onPointerEnter={() => paint(token.id)}
										onClick={(event) => {
											// The mouse already marked it on the way down (detail 0 = keyboard).
											if ((event.nativeEvent as PointerEvent).pointerType === "mouse" && event.detail > 0) return;
											onMark([token.id], !live.has(token.id));
										}}
										onDoubleClick={() => onPlay(token.start)}
										className={cn(
											"rounded px-1 py-0.5 data-[spoken]:bg-primary/25",
											token.kind === "pause" && "text-muted-foreground bg-muted mx-0.5 text-xs",
											token.filler && !live.has(token.id) && "underline decoration-amber-500 decoration-wavy underline-offset-4",
											live.has(token.id) && "bg-destructive/15 text-destructive line-through",
										)}
									>
										{token.kind === "pause" ? `··· ${((token.end - token.start) / TICKS_PER_SECOND).toFixed(1)}s` : token.text}
									</button>{" "}
								</span>
							))}
						</p>
						<button
							type="button"
							aria-label="Mark this sentence"
							title="Mark this sentence"
							aria-pressed={allMarked}
							className={cn(
								"flex size-8 shrink-0 items-center justify-center rounded-full",
								allMarked ? "text-destructive" : "text-muted-foreground hover:text-foreground",
							)}
							onClick={() => onMark(ids, !allMarked)}
						>
							<HugeiconsIcon icon={Scissor01Icon} className="size-4" />
						</button>
					</div>
				);
			})}
		</div>
	);
}

/** Lights up the word being said while the video plays (touches the page directly: no re-render per frame). */
function useSpokenWord(boxRef: React.RefObject<HTMLDivElement | null>) {
	const editor = useEditor();
	useEffect(() => {
		let lit: HTMLElement | null = null;
		const show = (time: number) => {
			const box = boxRef.current;
			if (!box) return;
			if (lit?.isConnected && Number(lit.dataset.start) <= time && time < Number(lit.dataset.end)) return;
			lit?.removeAttribute("data-spoken");
			lit = null;
			for (const word of box.querySelectorAll<HTMLElement>("[data-word]")) {
				if (Number(word.dataset.start) <= time && time < Number(word.dataset.end)) {
					lit = word;
					break;
				}
			}
			if (!lit) return;
			lit.setAttribute("data-spoken", "");
			if (editor.playback.getIsPlaying()) lit.scrollIntoView({ block: "nearest" });
		};
		const offUpdate = editor.playback.onUpdate(show);
		const offSeek = editor.playback.onSeek(show);
		return () => {
			offUpdate();
			offSeek();
		};
	}, [boxRef, editor]);
}
