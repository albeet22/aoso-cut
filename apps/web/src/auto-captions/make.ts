// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Speech (or singing) to caption clips in one call, for one-tap features. */
import type { EditorCore } from "@/core";
import { applyCaptionStyle, type CaptionStyle, captionsOnTrack } from "@/subtitles/caption-style";
import { insertCaptionChunksAsTextTrack } from "@/subtitles/insert";
import type { SubtitleStyleOverrides } from "@/subtitles/types";
import { type CaptionLength, groupWords } from "./group";
import type { CaptionLanguage, CaptionModelId } from "./models";
import { type CaptionProgress, canUseGpu, transcribeTimeline } from "./transcribe";

export async function makeCaptions({
	editor,
	model,
	language,
	length,
	placement,
	style,
	onProgress,
}: {
	editor: EditorCore;
	model: CaptionModelId;
	language: CaptionLanguage;
	length: CaptionLength;
	placement: SubtitleStyleOverrides["placement"];
	style: CaptionStyle;
	onProgress: (progress: CaptionProgress) => void;
}): Promise<number> {
	const words = await transcribeTimeline({
		editor,
		model,
		language,
		clipIds: [],
		device: (await canUseGpu()) ? "webgpu" : "wasm",
		onProgress,
	});
	const captions = groupWords(words, length).map((chunk) => ({ ...chunk, style: { placement } }));
	if (captions.length === 0) return 0;
	const trackId = insertCaptionChunksAsTextTrack({ editor, captions });
	if (trackId) await applyCaptionStyle(editor, captionsOnTrack(editor, trackId), style);
	return captions.length;
}
