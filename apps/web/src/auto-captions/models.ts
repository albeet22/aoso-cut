// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Speech models for automatic captions. They run on the device itself
 * (Whisper by OpenAI, converted to ONNX by the Hugging Face community, MIT
 * licence). Each is downloaded once and then works offline.
 */

export type CaptionModelId = "fast" | "accurate";

export interface CaptionModel {
	id: CaptionModelId;
	label: string;
	hint: string;
	repo: string;
	/** Download size in MB (processor version). */
	size: number;
	/** Download size in MB when the graphics card is used (computer). */
	gpuSize: number;
}

export type CaptionDevice = "wasm" | "webgpu";

/**
 * Files per device: the processor uses 8-bit files; the graphics card uses a
 * full-precision encoder and a 4-bit decoder (the pairing that stays accurate).
 */
export const MODEL_DTYPES: Record<CaptionDevice, Record<string, "q8" | "fp32" | "q4">> = {
	wasm: { encoder_model: "q8", decoder_model_merged: "q8" },
	webgpu: { encoder_model: "fp32", decoder_model_merged: "q4" },
};

export const CAPTION_MODELS: CaptionModel[] = [
	{
		id: "fast",
		label: "Fast",
		hint: "About 3 times quicker, but misses more words. Fine for clear English.",
		repo: "onnx-community/whisper-base_timestamped",
		size: 76,
		gpuSize: 199,
	},
	{
		id: "accurate",
		label: "Accurate",
		hint: "Recommended for Arabic and noisy sound. Takes longer on phones.",
		repo: "onnx-community/whisper-small_timestamped",
		size: 240,
		gpuSize: 561,
	},
];

export type CaptionLanguage = "arabic" | "english" | "auto";

export const CAPTION_LANGUAGES: Array<{ id: CaptionLanguage; label: string }> = [
	{ id: "arabic", label: "Arabic" },
	{ id: "english", label: "English" },
	{ id: "auto", label: "Detect" },
];

/** Where downloaded models are kept (the library's browser cache). */
export const MODEL_CACHE = "transformers-cache";
