// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * What the phone's full-screen export page shows once the video is made: where
 * it was saved, or what went wrong. The making itself is read from the
 * editor's export state.
 */
import { create } from "zustand";

export type ExportScreenPhase = "idle" | "done" | "failed";

interface ExportScreenState {
	/** An export started on a phone: the full-screen page follows it. */
	watching: boolean;
	phase: ExportScreenPhase;
	name: string;
	where: string;
	error: string;
	/** Files that couldn't be read, whose parts of the video are missing. */
	unreadable: string[];
	share: (() => void) | null;
	/** Several sizes at once: which video is being made. */
	batch: { index: number; total: number } | null;
	/** The phone has taken the graphics chip back for now. */
	waiting: boolean;
	setWaiting: (waiting: boolean) => void;
	begin: () => void;
	setBatch: (batch: { index: number; total: number } | null) => void;
	finish: (result: { name: string; where?: string; share?: (() => void) | null; unreadable?: string[] }) => void;
	fail: (error: string) => void;
	close: () => void;
}

export const useExportScreen = create<ExportScreenState>((set) => ({
	watching: false,
	phase: "idle",
	name: "",
	where: "",
	error: "",
	unreadable: [],
	share: null,
	batch: null,
	waiting: false,
	setWaiting: (waiting) => set({ waiting }),
	begin: () => set({ watching: true, waiting: false, phase: "idle", name: "", where: "", error: "", unreadable: [], share: null, batch: null }),
	setBatch: (batch) => set({ batch }),
	finish: ({ name, where = "", share = null, unreadable = [] }) => set({ phase: "done", name, where, share, unreadable }),
	fail: (error) => set({ phase: "failed", error }),
	close: () => set({ watching: false, phase: "idle", error: "", share: null, batch: null }),
}));
