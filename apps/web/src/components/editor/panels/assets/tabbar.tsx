"use client";

import { cn } from "@/utils/ui";
import {
	TAB_KEYS,
	tabs,
	useAssetsPanelStore,
} from "@/components/editor/panels/assets/assets-panel-store";

/**
 * The tool rail: every tool with its name, so nothing has to be guessed. It
 * runs the full height of the window, so all of them show on a small laptop.
 */
export function TabBar() {
	const { activeTab, setActiveTab } = useAssetsPanelStore();

	return (
		<nav
			aria-label="Tools"
			data-rtl-region
			className="scrollbar-hidden bg-background border-well flex w-[4.75rem] shrink-0 flex-col overflow-y-auto border-r-2"
		>
			{TAB_KEYS.map((tabKey) => {
				const tab = tabs[tabKey];
				const isActive = activeTab === tabKey;
				return (
					<button
						key={tabKey}
						type="button"
						aria-label={tab.label}
						aria-current={isActive ? "true" : undefined}
						data-tool-tab={tabKey}
						onClick={() => setActiveTab(tabKey)}
						className={cn(
							"focus-visible:ring-ring relative flex max-h-14 min-h-10 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 outline-none focus-visible:ring-2 focus-visible:ring-inset",
							isActive
								? "text-foreground bg-accent"
								: "text-muted-foreground hover:text-foreground",
							tabKey === "settings" && "mt-auto",
						)}
					>
						<tab.icon className="size-[1.125rem]" />
						<span className="max-w-full truncate text-[0.6875rem] leading-tight">
							{tab.label}
						</span>
					</button>
				);
			})}
		</nav>
	);
}
