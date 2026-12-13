// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Caption translation on this device with OPUS-MT models (Helsinki-NLP,
 * CC-BY-4.0, ONNX by Xenova). Pairs without a direct model go through English.
 */

export type LangCode = "ar" | "en" | "fr" | "es" | "de" | "ru" | "hi" | "tr";

export const FROM_LANGUAGES: Array<{ id: LangCode | "auto"; label: string }> = [
	{ id: "auto", label: "Detect" },
	{ id: "ar", label: "Arabic" },
	{ id: "en", label: "English" },
	{ id: "fr", label: "French" },
	{ id: "es", label: "Spanish" },
	{ id: "de", label: "German" },
	{ id: "ru", label: "Russian" },
	{ id: "tr", label: "Turkish" },
];

export const TO_LANGUAGES: Array<{ id: LangCode; label: string }> = [
	{ id: "en", label: "English" },
	{ id: "ar", label: "Arabic" },
	{ id: "fr", label: "French" },
	{ id: "es", label: "Spanish" },
	{ id: "de", label: "German" },
	{ id: "ru", label: "Russian" },
	{ id: "hi", label: "Hindi" },
];

/** Direct models that exist (each about 110 MB, downloaded once). */
const DIRECT = new Set(["ar-en", "en-ar", "en-fr", "en-es", "en-de", "en-ru", "en-hi", "fr-en", "es-en", "de-en", "ru-en", "tr-en"]);

/** Model names for translating `from` into `to` (one or two steps), or null. */
export function translationRoute(from: LangCode, to: LangCode): string[] | null {
	if (from === to) return [];
	const repo = (a: string, b: string) => `Xenova/opus-mt-${a}-${b}`;
	if (DIRECT.has(`${from}-${to}`)) return [repo(from, to)];
	if (DIRECT.has(`${from}-en`) && DIRECT.has(`en-${to}`)) return [repo(from, "en"), repo("en", to)];
	return null;
}

/** Arabic script means Arabic; anything else is taken as English. */
export function detectLanguage(texts: string[]): LangCode {
	const sample = texts.join(" ").slice(0, 2000);
	const arabic = (sample.match(/[؀-ۿ]/g) ?? []).length;
	const latin = (sample.match(/[A-Za-z]/g) ?? []).length;
	return arabic > latin ? "ar" : "en";
}
