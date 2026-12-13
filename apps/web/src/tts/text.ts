// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Text handling for text to speech: languages, clean-up and sentences. */

export const TTS_LANGUAGES = [
	{ id: "ar", label: "Arabic" },
	{ id: "en", label: "English" },
	{ id: "fr", label: "French" },
	{ id: "es", label: "Spanish" },
	{ id: "de", label: "German" },
	{ id: "tr", label: "Turkish" },
	{ id: "ru", label: "Russian" },
	{ id: "hi", label: "Hindi" },
	{ id: "it", label: "Italian" },
	{ id: "pt", label: "Portuguese" },
	{ id: "nl", label: "Dutch" },
	{ id: "id", label: "Indonesian" },
	{ id: "ja", label: "Japanese" },
	{ id: "ko", label: "Korean" },
	{ id: "vi", label: "Vietnamese" },
	{ id: "uk", label: "Ukrainian" },
	{ id: "pl", label: "Polish" },
	{ id: "el", label: "Greek" },
	{ id: "sv", label: "Swedish" },
	{ id: "da", label: "Danish" },
	{ id: "fi", label: "Finnish" },
	{ id: "cs", label: "Czech" },
	{ id: "sk", label: "Slovak" },
	{ id: "hu", label: "Hungarian" },
	{ id: "ro", label: "Romanian" },
	{ id: "bg", label: "Bulgarian" },
	{ id: "hr", label: "Croatian" },
	{ id: "sl", label: "Slovenian" },
	{ id: "lt", label: "Lithuanian" },
	{ id: "lv", label: "Latvian" },
	{ id: "et", label: "Estonian" },
] as const;

export type TtsLanguage = (typeof TTS_LANGUAGES)[number]["id"];

export const TTS_VOICES = [
	{ id: "F1", label: "Woman 1" },
	{ id: "F2", label: "Woman 2" },
	{ id: "F3", label: "Woman 3" },
	{ id: "F4", label: "Woman 4" },
	{ id: "F5", label: "Woman 5" },
	{ id: "M1", label: "Man 1" },
	{ id: "M2", label: "Man 2" },
	{ id: "M3", label: "Man 3" },
	{ id: "M4", label: "Man 4" },
	{ id: "M5", label: "Man 5" },
] as const;

export type TtsVoice = (typeof TTS_VOICES)[number]["id"];

/** The language of a text, from its letters. */
export function detectTtsLanguage(text: string): TtsLanguage {
	const count = (re: RegExp) => (text.match(re) ?? []).length;
	const scripts: Array<[TtsLanguage, number]> = [
		["ar", count(/[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g)],
		["ru", count(/[Ѐ-ӿ]/g)],
		["hi", count(/[ऀ-ॿ]/g)],
		["ko", count(/[가-힯ᄀ-ᇿ]/g)],
		["ja", count(/[぀-ヿ一-鿿]/g)],
		["el", count(/[Ͱ-Ͽ]/g)],
		["en", count(/[A-Za-z]/g)],
	];
	scripts.sort((a, b) => b[1] - a[1]);
	return scripts[0][1] > 0 ? scripts[0][0] : "en";
}

/** Persian digits to the Arabic ones the model knows. */
function arabicDigits(text: string): string {
	return text.replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06f0 + 0x0660));
}

/** The clean-up the model was trained with, plus Arabic punctuation. */
export function prepareText(text: string, lang: TtsLanguage): string {
	let t = arabicDigits(text).normalize("NFKD");
	t = t.replace(/\p{Extended_Pictographic}|️|‍/gu, "");
	const swaps: Record<string, string> = {
		"–": "-",
		"‑": "-",
		"—": "-",
		_: " ",
		"“": '"',
		"”": '"',
		"‘": "'",
		"’": "'",
		"´": "'",
		"`": "'",
		"[": " ",
		"]": " ",
		"|": " ",
		"/": " ",
		"#": " ",
		"→": " ",
		"←": " ",
		"ـ": "", // Arabic tatweel only stretches letters
		"«": '"',
		"»": '"',
		"؛": "،", // the model has no Arabic semicolon
		"…": ".",
	};
	for (const [from, to] of Object.entries(swaps)) t = t.replaceAll(from, to);
	t = t.replace(/[♥☆♡©\\*~^<>{}]/g, "");
	t = t.replaceAll("@", lang === "ar" ? " " : " at ");
	t = t.replace(/ ([,.!?;:'،؛؟])/g, "$1");
	t = t.replace(/"{2,}/g, '"').replace(/'{2,}/g, "'");
	t = t.replace(/\s+/g, " ").trim();
	if (t && !/[.!?;:,'"')\]}。」』】〉》›»؟،]$/.test(t)) t += ".";
	return `<${lang}>${t}</${lang}>`;
}

/** Splits text into sentences of at most `maxLen` letters, kept whole where possible. */
export function splitSentences(text: string, maxLen = 300): string[] {
	const out: string[] = [];
	for (const paragraph of text.split(/\n\s*\n+|\n/)) {
		const p = paragraph.trim();
		if (!p) continue;
		const sentences = p.split(/(?<=[.!?؟…。！？])\s+/);
		for (const sentence of sentences) {
			const s = sentence.trim();
			if (!s) continue;
			if (s.length <= maxLen) {
				out.push(s);
				continue;
			}
			// A very long sentence: break at commas, then at spaces.
			let rest = s;
			while (rest.length > maxLen) {
				const window = rest.slice(0, maxLen);
				let cut = Math.max(window.lastIndexOf("،"), window.lastIndexOf(","), window.lastIndexOf("؛"), window.lastIndexOf(";"));
				if (cut < maxLen / 3) cut = window.lastIndexOf(" ");
				if (cut < maxLen / 3) cut = maxLen - 1;
				out.push(rest.slice(0, cut + 1).trim());
				rest = rest.slice(cut + 1).trim();
			}
			if (rest) out.push(rest);
		}
	}
	return out;
}

/** Letter ids for the model, one per UTF-16 unit. Letters it doesn't know are left out. */
export function textToIds(prepared: string, indexer: ArrayLike<number>): BigInt64Array {
	const ids: bigint[] = [];
	for (let i = 0; i < prepared.length; i++) {
		const code = prepared.charCodeAt(i);
		const id = code < indexer.length ? indexer[code] : -1;
		if (id >= 0) ids.push(BigInt(id));
	}
	return BigInt64Array.from(ids);
}
