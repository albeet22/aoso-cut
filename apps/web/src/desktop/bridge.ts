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
		install: () => Promise<{ ok: boolean; version?: string; error?: string }>;
		onProgress: (listener: (value: number) => void) => () => void;
	};
}

/** The desktop bridge, or null in a normal browser. */
export function getDesktop(): DesktopBridge | null {
	if (typeof window === "undefined") return null;
	return (window as unknown as { aosoDesktop?: DesktopBridge }).aosoDesktop ?? null;
}
