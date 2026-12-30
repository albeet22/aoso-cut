// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Remembers that an export is running. If the note is still there when the
 * app opens again, the phone closed the app in the middle of it, nearly always
 * because memory ran out.
 */
const KEY = "aoso-export-running";

interface Note {
	projectId: string;
	at: number;
}

export function recordExport({ projectId }: { projectId: string }): () => void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ projectId, at: Date.now() } satisfies Note));
	} catch {
		// Nothing to remember it with.
	}
	return () => {
		try {
			localStorage.removeItem(KEY);
		} catch {
			// As above.
		}
	};
}

const CAREFUL_KEY = "aoso-export-careful";

/** After an export was cut short, until one finishes: the next starts at a smaller size. */
export function isCareful(): boolean {
	try {
		return localStorage.getItem(CAREFUL_KEY) === "1";
	} catch {
		return false;
	}
}

export function setCareful(on: boolean): void {
	try {
		if (on) localStorage.setItem(CAREFUL_KEY, "1");
		else localStorage.removeItem(CAREFUL_KEY);
	} catch {
		// Only a convenience.
	}
}

/** The export that was cut short, once. */
export function takeInterruptedExport(): Note | null {
	try {
		const saved = localStorage.getItem(KEY);
		if (!saved) return null;
		localStorage.removeItem(KEY);
		setCareful(true);
		return JSON.parse(saved) as Note;
	} catch {
		return null;
	}
}
