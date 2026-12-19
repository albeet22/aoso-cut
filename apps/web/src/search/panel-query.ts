// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * A panel's own search box uses the shared query, so a word typed in
 * "Search everything" arrives already typed. Going to another panel clears it
 * (except the panel a search itself opened).
 */
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { useGlobalSearch } from "./search-store";

let expectedTab: string | null = null;
let installed = false;

function install() {
	if (installed) return;
	installed = true;
	let last = useAssetsPanelStore.getState().activeTab;
	useAssetsPanelStore.subscribe((state) => {
		if (state.activeTab === last) return;
		last = state.activeTab;
		if (state.activeTab === expectedTab) {
			expectedTab = null;
			return;
		}
		expectedTab = null;
		if (useGlobalSearch.getState().query) useGlobalSearch.getState().clear();
	});
}

/** Called right before a search switches to `tab`, so that switch keeps the query. */
export function expectSearchTab(tab: string) {
	install();
	expectedTab = useAssetsPanelStore.getState().activeTab === tab ? null : tab;
}

/** [query, setQuery] for a panel's search box. */
export function usePanelQuery(): [string, (query: string) => void] {
	install();
	const query = useGlobalSearch((s) => s.query);
	const setQuery = useGlobalSearch((s) => s.setQuery);
	return [query, setQuery];
}
