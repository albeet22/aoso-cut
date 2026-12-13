// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Where the text-to-speech model comes from, and where it is kept. */

/** The packed model on the AOSO CUT "models" branch, fixed to one commit. */
export const TTS_PACK_BASE =
	"https://raw.githubusercontent.com/albeet22/aoso-cut/625f0f5e622b1654ca694f004c3ff3dc6f053cc3/tts/supertonic-3/v1";

/** The original files, used only if the packed ones can't be reached. */
export const TTS_UPSTREAM_BASE =
	"https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323";

/** The model's licence, which every user agrees to before the first download. */
export const TTS_LICENSE_URL = `${TTS_PACK_BASE.replace("raw.githubusercontent.com", "github.com").replace("/625f0f5e", "/blob/625f0f5e")}/LICENSE`;

/** Browser cache that keeps the downloaded files. */
export const TTS_CACHE = "aoso-tts";

export type TtsDevice = "wasm" | "webgpu";

/** About how much is downloaded the first time, in MB. */
export const TTS_DOWNLOAD_MB = 160;
