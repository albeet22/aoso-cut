// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Features the Windows app adds to the page (see desktop/preload.js). */

export type UpdateResult =
	| { ok: true; current: string; latest: string; available: boolean; notes: string; asset: { size: number } | null }
	| { ok: false; error: string };

export interface DesktopBridge {
	updates: {
		status: () => Promise<{ ok: boolean; version?: string; hasToken?: boolean; error?: string }>;
		setToken: (token: string) => Promise<{ ok: boolean; error?: string }>;
		check: () => Promise<UpdateResult>;
		/** Downloads the new version; `ready` means it waits for restart(). */
		install: () => Promise<{ ok: boolean; version?: string; ready?: boolean; error?: string }>;
		/** Closes the app, installs in the same folder and opens it again (absent in older builds). */
		restart?: (options: { url: string }) => Promise<{ ok: boolean; version?: string; error?: string }>;
		onProgress: (listener: (value: number) => void) => () => void;
	};
	/** Saving exports to a chosen file (absent in older app builds). */
	files?: {
		saveDialog: (name: string, extension: string) => Promise<{ ok: boolean; path?: string; name?: string; cancelled?: boolean }>;
		open: (path: string) => Promise<{ ok: boolean; id?: string; error?: string }>;
		write: (id: string, position: number, data: Uint8Array) => Promise<{ ok: boolean; error?: string }>;
		close: (id: string, keep: boolean) => Promise<{ ok: boolean; error?: string }>;
		reveal: (path: string) => Promise<{ ok: boolean }>;
		openPath: (path: string) => Promise<{ ok: boolean; error?: string }>;
	};
	/** Sharing a saved export (absent in older app builds). */
	share?: {
		openSite: (site: string) => Promise<{ ok: boolean }>;
		phoneStart: (path: string) => Promise<{ ok: boolean; url?: string; qr?: string | null; minutes?: number; error?: string }>;
		phoneStop: () => Promise<{ ok: boolean }>;
	};
	/** Screen recording (absent in older app builds). */
	capture?: {
		sources: () => Promise<
			| { ok: true; sources: CaptureSource[] }
			| { ok: false; error: string }
		>;
		choose: (id: string, withAudio: boolean) => Promise<{ ok: boolean; error?: string }>;
		cursorStart: (displayId: string) => Promise<{ ok: boolean; error?: string }>;
		cursorStop: () => Promise<{ ok: boolean; samples?: CursorSample[]; error?: string }>;
	};
}

export interface CaptureSource {
	id: string;
	name: string;
	kind: "screen" | "window";
	displayId: string;
	thumbnail: string;
}

/** Pointer position while recording: seconds, and 0..1 across the screen. */
export interface CursorSample {
	t: number;
	x: number;
	y: number;
}

/** The desktop bridge, or null in a normal browser. */
export function getDesktop(): DesktopBridge | null {
	if (typeof window === "undefined") return null;
	return (window as unknown as { aosoDesktop?: DesktopBridge }).aosoDesktop ?? null;
}
