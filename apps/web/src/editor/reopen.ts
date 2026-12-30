// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
const KEY = "aoso-reopened-at";
/** If it is needed again this soon, opening again doesn't help. */
const TOO_SOON_MS = 30_000;

/** Loads the page again, for when the phone has taken its graphics memory back. */
export function reopenEditor(): void {
	try {
		if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < TOO_SOON_MS) return;
		sessionStorage.setItem(KEY, String(Date.now()));
	} catch {
		// Without the note it is opened again all the same.
	}
	window.location.reload();
}
