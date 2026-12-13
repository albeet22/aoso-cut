// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Text handed to "Text to speech" from elsewhere (a text clip's "Read aloud"). */
import { create } from "zustand";
import type { MediaTime } from "@/wasm";

interface TtsDraft {
	text: string;
	start: MediaTime | null;
	set: (text: string, start: MediaTime | null) => void;
	clear: () => void;
}

export const useTtsDraft = create<TtsDraft>((set) => ({
	text: "",
	start: null,
	set: (text, start) => set({ text, start }),
	clear: () => set({ text: "", start: null }),
}));
