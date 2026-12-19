// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Search matching, in Arabic and English: case, accents, Arabic diacritics,
 * tatweel and the different alef / ya / ta marbuta spellings don't matter.
 * Names are English in the code; their Arabic translations are searched too,
 * so "زجاج" finds "Frosted glass".
 */
import { translateString } from "@/i18n/translate-dom";

export function normalizeSearch(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/[\u0300-\u036f\u064b-\u065f\u0670\u06d6-\u06ed]/g, "")
		.replace(/\u0640/g, "")
		.replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
		.replace(/\u0629/g, "\u0647")
		.replace(/\u0649/g, "\u064a")
		.replace(/\u0624/g, "\u0648")
		.replace(/\u0626/g, "\u064a")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

/** The words of a query, normalised; empty when there's nothing to look for. */
export function queryWords(query: string): string[] {
	return normalizeSearch(query).split(" ").filter(Boolean);
}

/** Everything a search looks at for one item: the texts and their Arabic translations. */
export function searchText(...texts: Array<string | undefined | null | readonly string[]>): string {
	const all: string[] = [];
	for (const t of texts) {
		if (!t) continue;
		for (const one of typeof t === "string" ? [t] : t) {
			all.push(one);
			const ar = translateString(one);
			if (ar) all.push(ar);
		}
	}
	return normalizeSearch(all.join(" "));
}

/** True when every word of the query is found in the item (as the start of one of its words, or inside it). */
export function matchesWords(words: string[], haystack: string): boolean {
	if (words.length === 0) return true;
	return words.every((w) => haystack.includes(w));
}

/** Higher is a better match: the name starting with the query beats a keyword hit. */
export function matchScore(words: string[], name: string, haystack: string): number {
	if (!matchesWords(words, haystack)) return 0;
	const n = searchText(name);
	const q = words.join(" ");
	if (n === q) return 4;
	if (n.startsWith(q)) return 3;
	if (words.every((w) => n.includes(w))) return 2;
	return 1;
}
