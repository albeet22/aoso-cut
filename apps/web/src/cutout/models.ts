// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Background removal models. Both run on the device and are downloaded once:
 * MODNet for people (Apache-2.0) and ORMBG for any subject (Apache-2.0).
 */

export type CutoutSubject = "people" | "anything";

export interface CutoutModel {
	id: CutoutSubject;
	label: string;
	hint: string;
	repo: string;
	/** Download size in MB. */
	size: number;
	dtype: "fp32" | "q8";
	/** Side, in pixels, of the picture the model looks at. */
	inputSize: number;
	/** Smaller for videos on the processor: many frames to go through. */
	videoInputSize: number;
}

export const CUTOUT_MODELS: CutoutModel[] = [
	{
		id: "people",
		label: "People",
		hint: "Best for a person talking, dancing or posing.",
		repo: "Xenova/modnet",
		size: 25,
		dtype: "fp32",
		inputSize: 512,
		videoInputSize: 256,
	},
	{
		id: "anything",
		label: "Anything",
		hint: "Products, pets, objects. Slower.",
		repo: "onnx-community/ormbg-ONNX",
		size: 43,
		dtype: "q8",
		inputSize: 1024,
		videoInputSize: 512,
	},
];
