// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { useEffect, useState, useSyncExternalStore } from "react";

/** The phone layout: a narrow window, or a phone turned on its side (see app/globals.css). */
const PHONE_QUERY = "(max-width: 820px), (max-device-height: 520px) and (pointer: coarse)";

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

/** A keyboard takes at least this much of the screen's height. */
const KEYBOARD_PX = 140;

/**
 * Whether a phone's keyboard is up: something is being written, and the page
 * has become shorter. It stays so until the page is tall again, not until the
 * box loses the focus: that happens in the middle of a tap on a button, which
 * would then move away from under the finger.
 */
export function useIsWriting(): boolean {
	const [writing, setWriting] = useState(false);
	useEffect(() => {
		let tallest = window.innerHeight;
		let width = window.innerWidth;
		const update = () => {
			// Turned on its side it is another screen.
			if (window.innerWidth !== width) tallest = window.innerHeight;
			width = window.innerWidth;
			tallest = Math.max(tallest, window.innerHeight);
			const active = document.activeElement;
			const typing = active instanceof HTMLElement && (active.isContentEditable || active.matches("textarea, input:not([type=checkbox], [type=radio], [type=range])"));
			const isShort = tallest - window.innerHeight > KEYBOARD_PX;
			setWriting((was) => isShort && (typing || was));
		};
		window.addEventListener("resize", update);
		document.addEventListener("focusin", update);
		return () => {
			window.removeEventListener("resize", update);
			document.removeEventListener("focusin", update);
		};
	}, []);
	return writing;
}
