// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * One-tap lyric video: the song goes on the timeline, a slow moving
 * background goes behind it, and the words that are sung appear line by line
 * in a Lyrics style (script font, soft glow, words drifting in out of a blur).
 */
import { toast } from "sonner";
import { makeCaptions } from "@/auto-captions/make";
import type { CaptionLanguage, CaptionModelId } from "@/auto-captions/models";
import type { EditorCore } from "@/core";
import { importFilesToTimeline } from "@/media/quick-import";
import { TEXT_PRESETS } from "@/text/presets";
import type { MediaTime } from "@/wasm";

const BACKGROUNDS = ["night-sky", "aurora", "bokeh-night", "flow-galaxy", "bokeh-royal", "flow-night", "bokeh-grape", "bokeh-ocean"];

const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

function readCaptionChoices(): { model: CaptionModelId; language: CaptionLanguage } {
	try {
		const saved = JSON.parse(localStorage.getItem("aoso-auto-captions") ?? "{}") as { model?: CaptionModelId; language?: CaptionLanguage };
		return { model: saved.model ?? "accurate", language: saved.language ?? "arabic" };
	} catch {
		return { model: "accurate", language: "arabic" };
	}
}

export async function makeLyricVideo(editor: EditorCore, song: File): Promise<void> {
	const { model, language } = readCaptionChoices();
	const id = toast.loading("Making the lyric video…", { description: "Adding the song" });
	try {
		editor.playback.seek({ time: 0 as MediaTime });
		await importFilesToTimeline({ editor, files: [song], audioAt: 0 as MediaTime });
		await editor.project.updateSettings({ settings: { background: { type: "animated", preset: pick(BACKGROUNDS) } } });

		// A Lyrics style in the song's script (Arabic calligraphy or a Latin script).
		const arabicFonts = /Ruqaa|Ruwudu|Nastaliq|Gulzar|Kufi|Amiri|Katibeh|Alkalami|Vibes|Blaka|Marhey/;
		const lyrics = TEXT_PRESETS.filter((p) => p.group === "lyrics");
		const fitting = lyrics.filter((p) => arabicFonts.test(String(p.params.fontFamily)) === (language === "arabic"));
		const preset = pick(fitting.length ? fitting : lyrics);

		const count = await makeCaptions({
			editor,
			model,
			language,
			length: "sentence",
			placement: { verticalAlign: "middle" },
			style: { presetId: preset.id, fontSize: language === "arabic" ? 11 : 12, letters: preset.letterAnim ?? null, reveal: null },
			onProgress: (p) =>
				toast.loading("Making the lyric video…", {
					id,
					description:
						p.step === "download"
							? `Downloading the speech model (once): ${Math.round(p.loaded / 1_048_576)} of ${Math.round(p.total / 1_048_576)} MB`
							: p.step === "listening"
								? `Listening to the words… part ${p.done + 1} of ${p.total}`
								: "Preparing the song…",
				}),
		});
		if (count === 0) toast.info("The song is in, but no words were heard", { id, description: "Instrumental? Add text from the Text panel." });
		else toast.success("Lyric video ready", { id, description: `${count} lines. Tap a line to fix a word; Captions › Caption style changes the look.` });
	} catch (error) {
		toast.error("Couldn't make the lyric video", { id, description: error instanceof Error ? error.message : String(error) });
	}
}
