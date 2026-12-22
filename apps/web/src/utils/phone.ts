// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { useSyncExternalStore } from "react";

/** The phone layout: a narrow window, or a phone turned on its side. */
const PHONE_QUERY = "(max-width: 820px), (max-height: 520px) and (pointer: coarse)";

export function isPhoneLayout(): boolean {
	return typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE_QUERY).matches);
}

export function onPhoneLayoutChange(listener: () => void): () => void {
	const query = window.matchMedia(PHONE_QUERY);
	query.addEventListener("change", listener);
	return () => query.removeEventListener("change", listener);
}

/** Whether the phone layout is showing; follows the window as it changes size. */
export function useIsPhone(): boolean {
	return useSyncExternalStore(onPhoneLayoutChange, isPhoneLayout, () => false);
}
