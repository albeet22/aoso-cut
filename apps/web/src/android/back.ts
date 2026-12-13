// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The phone's Back button. The Android app (MainActivity) asks
 * window.__aosoBack() first; only if nothing here handles it does it go back a
 * page, or close the app on the first page. Without this, Back closed the
 * whole app even with a panel open.
 */
import { useEffect, useRef } from "react";
import { PROJECTS_HREF } from "@/app-target";

type Handler = { run: () => boolean; priority: number };
const handlers: Handler[] = [];

/** An open menu, popup or dialog closes the way Escape closes it. */
function closeOverlay(): boolean {
	const open = document.querySelector(
		'[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [data-radix-popper-content-wrapper] [data-state="open"]',
	);
	if (!open) return false;
	const target = document.activeElement ?? document.body;
	target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
	return true;
}

/** What Back does now: "handled", or "" to go back a page. */
export function handleBack(): "handled" | "" {
	// Higher priority first (the export page over the editor), then the newest.
	const order = handlers.map((h, i) => ({ h, i })).sort((a, b) => b.h.priority - a.h.priority || b.i - a.i);
	for (const { h } of order) {
		if (h.run()) return "handled";
	}
	return "";
}

if (typeof window !== "undefined") {
	(window as unknown as { __aosoBack?: () => string }).__aosoBack = () => {
		try {
			if (closeOverlay()) return "handled";
			if (handleBack()) return "handled";
			// In the editor, Back goes to the project list; on the list (the
			// first page) the app closes, as Android apps do.
			if (location.pathname.includes("/editor")) {
				if (history.length > 1) history.back();
				else location.assign(PROJECTS_HREF);
				return "handled";
			}
			return "";
		} catch {
			return "";
		}
	};
}

/**
 * While mounted, `onBack` gets the Back button (higher `priority` first); it
 * returns true when it used it.
 */
export function useBackButton(onBack: () => boolean, priority = 0) {
	const latest = useRef(onBack);
	latest.current = onBack;
	useEffect(() => {
		const handler: Handler = { run: () => latest.current(), priority };
		handlers.push(handler);
		return () => {
			const at = handlers.indexOf(handler);
			if (at >= 0) handlers.splice(at, 1);
		};
	}, [priority]);
}
