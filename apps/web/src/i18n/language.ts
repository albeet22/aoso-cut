// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Interface language (Arabic by default), remembered on this computer. */

export type Language = "ar" | "en";
const KEY = "aoso-language";
const listeners = new Set<() => void>();

export function getLanguage(): Language {
	try {
		const stored = localStorage.getItem(KEY);
		return stored === "en" ? "en" : "ar";
	} catch {
		return "ar";
	}
}

export function setLanguage(language: Language): void {
	try {
		localStorage.setItem(KEY, language);
	} catch {
		// Storage may be unavailable; the choice then lasts for this session.
	}
	for (const listener of listeners) listener();
}

export function subscribeLanguage(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
