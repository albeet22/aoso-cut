"use client";

import { Separator } from "@/components/ui/separator";
import { type Tab, useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { TabBar } from "./tabbar";
import { Captions } from "@/subtitles/components/assets-view";
import { MediaView } from "./views/assets";
import { SettingsView } from "./views/settings";
import { SoundsView } from "@/sounds/components/assets-view";
import { TemplatesView } from "@/templates/components/templates-view";
import { StickersView } from "@/stickers/components/assets-view";
import { TextView } from "@/text/components/assets-view";
import { EffectsView } from "@/effects/components/assets-view";
import { TransitionsView } from "@/transitions/components/transitions-view";
import { FiltersView } from "@/filters/components/filters-view";
import { AnimationView } from "@/motion/components/animation-view";

/** One tool's content without the tab rail (the phone layout shows it in a sheet). */
export function AssetsView({ tab }: { tab: Tab }) {
	return <>{viewFor(tab)}</>;
}

function viewFor(tab: Tab): React.ReactNode {
	const viewMap: Record<Tab, React.ReactNode> = {
		media: <MediaView />,
		templates: <TemplatesView />,
		sounds: <SoundsView />,
		text: <TextView />,
		stickers: <StickersView />,
		effects: <EffectsView />,
		transitions: <TransitionsView />,
		animation: <AnimationView />,
		captions: <Captions />,
		adjustment: <FiltersView />,
		settings: <SettingsView />,
	};
	return viewMap[tab];
}

export function AssetsPanel() {
	const { activeTab } = useAssetsPanelStore();

	return (
		<div data-rtl-region className="panel bg-background flex h-full rounded-sm border overflow-hidden">
			<TabBar />
			<Separator orientation="vertical" />
			<div className="flex-1 overflow-hidden">{viewFor(activeTab)}</div>
		</div>
	);
}
