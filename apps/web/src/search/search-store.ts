// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** The query from "Search everything": each panel shows only what matches it. */
import { create } from "zustand";

interface GlobalSearch {
	query: string;
	setQuery: (query: string) => void;
	clear: () => void;
}

export const useGlobalSearch = create<GlobalSearch>((set) => ({
	query: "",
	setQuery: (query) => set({ query }),
	clear: () => set({ query: "" }),
}));
