"use client";
import { LayoutPicker } from "@/layouts/components/layout-picker";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useEditor } from "@/editor/use-editor";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { usePropertiesStore } from "./stores/properties-store";
import { getPropertiesConfig } from "./registry";
import { cn } from "@/utils/ui";
import { EmptyView } from "./empty-view";
import { invokeAction, type TActionWithOptionalArgs } from "@/actions";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Delete02Icon, ScissorIcon } from "@hugeicons/core-free-icons";

export function PropertiesPanel() {
	const editor = useEditor();
	useEditor((e) => e.scenes.getActiveSceneOrNull());
	useEditor((e) => e.media.getAssets());
	const { selectedElements } = useElementSelection();
	const { activeTabPerType, setActiveTab } = usePropertiesStore();

	if (selectedElements.length === 0) {
		return (
			<div data-rtl-region className="panel bg-background flex h-full flex-col items-center justify-center overflow-hidden rounded-sm border">
				<EmptyView />
			</div>
		);
	}

	if (selectedElements.length > 1) {
		return (
			<div data-rtl-region className="panel bg-background flex h-full flex-col overflow-hidden rounded-sm border">
				<QuickActions count={selectedElements.length} />
				<LayoutPicker />
				<div className="flex flex-1 items-center justify-center">
					<p className="text-muted-foreground text-sm">
						{`${selectedElements.length} items selected`}
					</p>
				</div>
			</div>
		);
	}

	const mediaAssets = editor.media.getAssets();

	const elementsWithTracks = editor.timeline.getElementsWithTracks({
		elements: selectedElements,
	});
	const elementWithTrack = elementsWithTracks[0];

	if (!elementWithTrack) return null;

	const { element, track } = elementWithTrack;
	const config = getPropertiesConfig({ element, mediaAssets });
	const visibleTabs = config.tabs;

	const storedTabId = activeTabPerType[element.type];
	const isStoredTabVisible = visibleTabs.some((t) => t.id === storedTabId);
	const activeTabId = isStoredTabVisible ? storedTabId : config.defaultTab;
	const activeTab =
		visibleTabs.find((t) => t.id === activeTabId) ?? visibleTabs[0];

	if (!activeTab) return null;

	return (
		<div data-rtl-region className="panel bg-background flex h-full overflow-hidden rounded-sm border">
			<TooltipProvider delayDuration={0}>
				<div className="flex shrink-0 flex-col gap-0.5 border-r p-1 scrollbar-hidden overflow-y-auto">
					{visibleTabs.map((tab) => (
						<Tooltip key={tab.id}>
							<TooltipTrigger asChild>
								<Button
									variant={tab.id === activeTab.id ? "secondary" : "ghost"}
									size="icon"
									onClick={() =>
										setActiveTab({
											elementType: element.type,
											tabId: tab.id,
										})
									}
									aria-label={tab.label}
									className={cn(
										"shrink-0",
										"h-8 w-8",
										tab.id !== activeTab.id && "text-muted-foreground",
									)}
								>
									{tab.icon}
								</Button>
							</TooltipTrigger>
							<TooltipContent side="right">{tab.label}</TooltipContent>
						</Tooltip>
					))}
				</div>
			</TooltipProvider>
			<div className="flex min-w-0 flex-1 flex-col">
				<QuickActions count={1} />
				<ScrollArea className="flex-1 scrollbar-hidden">
					{activeTab.content({ trackId: track.id })}
				</ScrollArea>
			</div>
		</div>
	);
}

/** Labelled shortcuts for the most common edits on the selection. */
function QuickActions({ count }: { count: number }) {
	const run = (action: TActionWithOptionalArgs) => () => invokeAction(action);
	return (
		<div className="flex shrink-0 items-center gap-1 border-b px-2 py-1.5">
			<Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={run("duplicate-selected")}>
				<HugeiconsIcon icon={Copy01Icon} className="size-3.5" />
				Duplicate
			</Button>
			{count === 1 && (
				<Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={run("split")}>
					<HugeiconsIcon icon={ScissorIcon} className="size-3.5" />
					Split
				</Button>
			)}
			<Button
				variant="ghost"
				size="sm"
				className="text-destructive hover:text-destructive ml-auto h-7 gap-1.5 px-2 text-xs"
				onClick={run("delete-selected")}
			>
				<HugeiconsIcon icon={Delete02Icon} className="size-3.5" />
				Delete
			</Button>
		</div>
	);
}
