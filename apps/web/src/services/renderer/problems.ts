// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Files that couldn't be read while a video was made, to say so at the end. */
const names = new Set<string>();

export function noteUnreadable(name: string): void {
	names.add(name);
}

/** The names noted since the last call. */
export function takeUnreadable(): string[] {
	const list = [...names];
	names.clear();
	return list;
}
