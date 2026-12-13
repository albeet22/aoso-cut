// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * What the phone's full-screen export page shows after the video is made:
 * saving it to the gallery, then where it went (or what went wrong).
 * The making itself is read from the editor's export state.
 */
import { create } from "zustand";

export type ExportScreenPhase = "idle" | "saving" | "done" | "failed";

interface ExportScreenState {
	/** An export started on a phone: the full-screen page follows it. */
	watching: boolean;
	phase: ExportScreenPhase;
	/** Saving progress, 0-1. */
	saved: number;
	name: string;
	where: string;
	error: string;
	share: (() => void) | null;
	/** Several sizes at once: which video is being made. */
	batch: { index: number; total: number } | null;
	begin: () => void;
	setBatch: (batch: { index: number; total: number } | null) => void;
	saving: (name: string, saved: number) => void;
	finish: (result: { name: string; where?: string; share?: (() => void) | null }) => void;
	fail: (error: string) => void;
	close: () => void;
}

export const useExportScreen = create<ExportScreenState>((set) => ({
	watching: false,
	phase: "idle",
	saved: 0,
	name: "",
	where: "",
	error: "",
	share: null,
	batch: null,
	begin: () => set({ watching: true, phase: "idle", saved: 0, name: "", where: "", error: "", share: null, batch: null }),
	setBatch: (batch) => set({ batch }),
	saving: (name, saved) => set({ phase: "saving", name, saved }),
	finish: ({ name, where = "", share = null }) => set({ phase: "done", name, where, share, saved: 1 }),
	fail: (error) => set({ phase: "failed", error }),
	close: () => set({ watching: false, phase: "idle", saved: 0, error: "", share: null, batch: null }),
}));
