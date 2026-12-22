import type { ElementType } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
	AnimationToolIcon,
	CaptionsToolIcon,
	EffectsToolIcon,
	FiltersToolIcon,
	MediaToolIcon,
	SettingsToolIcon,
	SoundsToolIcon,
	StickersToolIcon,
	TemplatesToolIcon,
	TextToolIcon,
	TransitionsToolIcon,
} from "@/components/editor/tool-icons";

export const TAB_KEYS = [
	"media",
	"templates",
	"sounds",
	"text",
	"captions",
	"stickers",
	"effects",
	"transitions",
	"animation",
	"adjustment",
	"settings",
] as const;

export type Tab = (typeof TAB_KEYS)[number];

export const tabs = {
	media: { icon: MediaToolIcon, label: "Media" },
	templates: { icon: TemplatesToolIcon, label: "Templates" },
	sounds: { icon: SoundsToolIcon, label: "Sounds" },
	text: { icon: TextToolIcon, label: "Text" },
	stickers: { icon: StickersToolIcon, label: "Stickers" },
	effects: { icon: EffectsToolIcon, label: "Effects" },
	transitions: { icon: TransitionsToolIcon, label: "Transitions" },
	animation: { icon: AnimationToolIcon, label: "Animation" },
	captions: { icon: CaptionsToolIcon, label: "Captions" },
	adjustment: { icon: FiltersToolIcon, label: "Filters" },
	settings: { icon: SettingsToolIcon, label: "Settings" },
} satisfies Record<
	Tab,
	{ icon: ElementType<{ className?: string }>; label: string }
>;

export type MediaViewMode = "grid" | "list";
export type MediaSortKey = "name" | "type" | "duration" | "size";
export type MediaSortOrder = "asc" | "desc";

interface AssetsPanelStore {
	activeTab: Tab;
	setActiveTab: (tab: Tab) => void;
	highlightMediaId: string | null;
	requestRevealMedia: (mediaId: string) => void;
	clearHighlight: () => void;

	/* Media */
	mediaViewMode: MediaViewMode;
	setMediaViewMode: (mode: MediaViewMode) => void;
	mediaSortBy: MediaSortKey;
	mediaSortOrder: MediaSortOrder;
	setMediaSort: (args: { key: MediaSortKey; order: MediaSortOrder }) => void;
}

export const useAssetsPanelStore = create<AssetsPanelStore>()(
	persist(
		(set) => ({
			activeTab: "media",
			setActiveTab: (tab) => set({ activeTab: tab }),
			highlightMediaId: null,
			requestRevealMedia: (mediaId) =>
				set({ activeTab: "media", highlightMediaId: mediaId }),
			clearHighlight: () => set({ highlightMediaId: null }),
			mediaViewMode: "grid",
			setMediaViewMode: (mode) => set({ mediaViewMode: mode }),
			mediaSortBy: "name",
			mediaSortOrder: "asc",
			setMediaSort: ({ key, order }) =>
				set({ mediaSortBy: key, mediaSortOrder: order }),
		}),
		{
			name: "assets-panel",
			partialize: (state) => ({
				mediaViewMode: state.mediaViewMode,
				mediaSortBy: state.mediaSortBy,
				mediaSortOrder: state.mediaSortOrder,
			}),
		},
	),
);
