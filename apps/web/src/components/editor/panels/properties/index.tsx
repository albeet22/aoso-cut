"use client";
import { CarryTogether } from "@/stage/components/space-section";
import { LayoutPicker } from "@/layouts/components/layout-picker";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { usePropertiesStore } from "./stores/properties-store";
import { getPropertiesConfig } from "./registry";
import { findTrackInSceneTracks } from "@/timeline";
import { cn } from "@/utils/ui";
import { EmptyView } from "./empty-view";
import { invokeAction, type TActionWithOptionalArgs } from "@/actions";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Delete02Icon, ScissorIcon } from "@hugeicons/core-free-icons";

export function PropertiesPanel() {
	const { selectedElements } = useElementSelection();

	if (selectedElements.length === 0) {
		return (
			<div data-rtl-region className="bg-background flex h-full flex-col overflow-hidden">
				<EmptyView />
			</div>
		);
	}

	if (selectedElements.length > 1) {
		return (
			<div data-rtl-region className="bg-background flex h-full flex-col overflow-hidden">
				<QuickActions count={selectedElements.length} />
				<LayoutPicker />
				<CarryTogether />
				<div className="flex flex-1 items-center justify-center">
					<p className="text-muted-foreground text-sm">
						{`${selectedElements.length} items selected`}
					</p>
				</div>
			</div>
		);
	}

	return <ClipSettings trackId={selectedElements[0].trackId} elementId={selectedElements[0].elementId} />;
}

function ClipSettings({ trackId, elementId }: { trackId: string; elementId: string }) {
	const editor = useEditor();
	useEditor((e) => e.media.getAssets());
	// The clip as it looks right now, in the middle of a drag too. With the
	// saved one a slider would stand still under the finger, and be let go of
	// without a change to keep.
	const tracks = useEditor((e) => e.timeline.getPreviewTracks());
	const { activeTabPerType, setActiveTab } = usePropertiesStore();

	const element = tracks
		? findTrackInSceneTracks({ tracks, trackId })?.elements.find((candidate) => candidate.id === elementId)
		: undefined;
	if (!element) return null;

	const config = getPropertiesConfig({ element, mediaAssets: editor.media.getAssets() });
	const visibleTabs = config.tabs;

	const storedTabId = activeTabPerType[element.type];
	const isStoredTabVisible = visibleTabs.some((t) => t.id === storedTabId);
	const activeTabId = isStoredTabVisible ? storedTabId : config.defaultTab;
	const activeTab =
		visibleTabs.find((t) => t.id === activeTabId) ?? visibleTabs[0];

	if (!activeTab) return null;

	return (
		<div data-rtl-region className="bg-background flex h-full overflow-hidden [html:not(.lang-ar)_&]:flex-row-reverse">
			<nav
				aria-label="Clip settings"
				data-clip-settings
				className="border-well scrollbar-hidden flex w-16 shrink-0 flex-col overflow-y-auto border-l-2 phone:border-x"
			>
				{visibleTabs.map((tab) => {
					const isActive = tab.id === activeTab.id;
					return (
						<button
							key={tab.id}
							type="button"
							aria-label={tab.label}
							aria-current={isActive ? "true" : undefined}
							onClick={() => setActiveTab({ elementType: element.type, tabId: tab.id })}
							className={cn(
								"focus-visible:ring-ring flex min-h-13 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 px-1 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-inset [&_svg]:size-4",
								isActive ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
							)}
						>
							{tab.icon}
							<span className="line-clamp-2 text-center text-[0.625rem] leading-tight">{tab.label}</span>
						</button>
					);
				})}
			</nav>
			<div className="flex min-w-0 flex-1 flex-col">
				<QuickActions count={1} />
				<ScrollArea className="flex-1 scrollbar-hidden">
					{activeTab.content({ trackId })}
				</ScrollArea>
			</div>
		</div>
	);
}

/** Labelled shortcuts for the most common edits on the selection. Phones have them in the row under the clip settings. */
function QuickActions({ count }: { count: number }) {
	const run = (action: TActionWithOptionalArgs) => () => invokeAction(action);
	return (
		<div className="@container/actions flex h-11 shrink-0 items-center gap-1 px-1.5 phone:hidden">
			<Button variant="ghost" size="sm" aria-label="Duplicate" title="Duplicate" className="h-7 gap-1 px-1.5 text-xs" onClick={run("duplicate-selected")}>
				<HugeiconsIcon icon={Copy01Icon} className="size-3.5" />
				<span className="@max-[13.6rem]/actions:hidden">Duplicate</span>
			</Button>
			{count === 1 && (
				<Button variant="ghost" size="sm" aria-label="Split" title="Split" className="h-7 gap-1 px-1.5 text-xs" onClick={run("split")}>
					<HugeiconsIcon icon={ScissorIcon} className="size-3.5" />
					<span className="@max-[13.6rem]/actions:hidden">Split</span>
				</Button>
			)}
			<Button
				variant="ghost"
				size="sm"
				aria-label="Delete"
				title="Delete"
				className="text-destructive hover:text-destructive ms-auto h-7 gap-1 px-1.5 text-xs"
				onClick={run("delete-selected")}
			>
				<HugeiconsIcon icon={Delete02Icon} className="size-3.5" />
				<span className="@max-[13.6rem]/actions:hidden">Delete</span>
			</Button>
		</div>
	);
}
