// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** What was heard in each media file. Kept on this device, so a project's text is there when it's opened again. */
import { create } from "zustand";
import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import type { MediaTranscript, Transcripts } from "./transcript";

const adapter = new IndexedDBAdapter<MediaTranscript>({
	dbName: "aoso-transcripts",
	storeName: "transcripts",
	version: 1,
});

interface TranscriptStore {
	transcripts: Transcripts;
	/** Which card the Captions tool shows. */
	view: "captions" | "text";
	setView: (view: "captions" | "text") => void;
	/** Reads what is known about these files (once each). */
	load: (mediaIds: string[]) => Promise<void>;
	save: (mediaId: string, transcript: MediaTranscript) => void;
	forget: (mediaIds: string[]) => void;
}

const asked = new Set<string>();

export const useTranscripts = create<TranscriptStore>((set, get) => ({
	transcripts: {},
	view: "captions",
	setView: (view) => set({ view }),
	load: async (mediaIds) => {
		const fresh = mediaIds.filter((id) => !asked.has(id) && !get().transcripts[id]);
		if (fresh.length === 0) return;
		for (const id of fresh) asked.add(id);
		const found = await Promise.all(
			fresh.map(async (id) => [id, await adapter.get(id).catch(() => null)] as const),
		);
		const known = found.filter((entry): entry is readonly [string, MediaTranscript] => Array.isArray(entry[1]?.words));
		if (known.length > 0) set({ transcripts: { ...Object.fromEntries(known), ...get().transcripts } });
	},
	save: (mediaId, transcript) => {
		set({ transcripts: { ...get().transcripts, [mediaId]: transcript } });
		void adapter.set({ key: mediaId, value: transcript }).catch(() => {
			// Remembered until the app closes.
		});
	},
	forget: (mediaIds) => {
		const rest = { ...get().transcripts };
		for (const id of mediaIds) {
			delete rest[id];
			void adapter.remove(id).catch(() => undefined);
		}
		set({ transcripts: rest });
	},
}));
