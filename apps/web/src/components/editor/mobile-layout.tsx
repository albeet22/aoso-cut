// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Cancel01Icon, Edit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import { AssetsView } from "@/components/editor/panels/assets";
import { type Tab, TAB_KEYS, tabs, useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { PropertiesPanel } from "@/components/editor/panels/properties";
import { PreviewPanel } from "@/preview/components";
import { Timeline } from "@/timeline/components";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { cn } from "@/utils/ui";

type Sheet = { kind: "tool"; tab: Tab } | { kind: "edit" } | null;

/**
 * The phone layout: preview on top, timeline in the middle, a row of tools
 * at the bottom. A tool opens in a sheet from the bottom; "Edit" opens the
 * properties of the selected clip.
 */
export function MobileEditorLayout({ preview }: { preview: React.ComponentProps<typeof PreviewPanel> }) {
	const [sheet, setSheet] = useState<Sheet>(null);
	const setActiveTab = useAssetsPanelStore((s) => s.setActiveTab);
	const { selectedElements } = useElementSelection();
	const hasSelection = selectedElements.length > 0;
	const lastCount = useRef(0);

	// Selecting a clip shows its properties, the way phone editors do.
	useEffect(() => {
		if (selectedElements.length > 0 && lastCount.current === 0 && sheet === null) setSheet({ kind: "edit" });
		if (selectedElements.length === 0 && sheet?.kind === "edit") setSheet(null);
		lastCount.current = selectedElements.length;
	}, [selectedElements.length, sheet]);

	const openTool = (tab: Tab) => {
		setActiveTab(tab);
		setSheet((current) => (current?.kind === "tool" && current.tab === tab ? null : { kind: "tool", tab }));
	};

	const title = sheet?.kind === "tool" ? tabs[sheet.tab].label : sheet?.kind === "edit" ? "Edit" : "";

	return (
		<div className="relative flex size-full flex-col gap-1" data-mobile-layout>
			<div className="h-[36%] min-h-[180px] shrink-0 px-1">
				<PreviewPanel {...preview} />
			</div>
			<div className="min-h-0 flex-1 px-1">
				<Timeline />
			</div>
			<nav
				className="bg-background flex h-16 shrink-0 items-stretch gap-1 overflow-x-auto border-t px-1 [scrollbar-width:none]"
				aria-label="Tools"
				data-rtl-region
				style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
			>
				<ToolButton
					label="Edit"
					icon={<HugeiconsIcon icon={Edit02Icon} className="size-5" />}
					active={sheet?.kind === "edit"}
					highlight={hasSelection}
					onClick={() => setSheet((s) => (s?.kind === "edit" ? null : { kind: "edit" }))}
				/>
				{TAB_KEYS.map((key) => {
					const Icon = tabs[key].icon;
					return (
						<ToolButton
							key={key}
							label={tabs[key].label}
							icon={<Icon className="size-5" />}
							active={sheet?.kind === "tool" && sheet.tab === key}
							onClick={() => openTool(key)}
						/>
					);
				})}
			</nav>
			{sheet && (
				<div
					className="bg-background absolute inset-x-0 bottom-16 z-40 flex h-[58%] flex-col rounded-t-2xl border-t shadow-[0_-8px_30px_rgba(0,0,0,0.25)]"
					data-mobile-sheet
				>
					<div className="flex h-11 shrink-0 items-center justify-between px-3">
						<span className="text-sm font-semibold">{title}</span>
						<button
							type="button"
							aria-label="Close"
							className="hover:bg-accent flex size-9 items-center justify-center rounded-full"
							onClick={() => setSheet(null)}
						>
							<HugeiconsIcon icon={Cancel01Icon} className="size-5" />
						</button>
					</div>
					<div className="min-h-0 flex-1 overflow-hidden" data-rtl-region>
						{sheet.kind === "tool" ? <AssetsView tab={sheet.tab} /> : <PropertiesPanel />}
					</div>
				</div>
			)}
		</div>
	);
}

function ToolButton({
	label,
	icon,
	active,
	highlight,
	onClick,
}: {
	label: string;
	icon: React.ReactNode;
	active: boolean;
	highlight?: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={cn(
				"flex min-w-[64px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[11px]",
				active ? "text-primary bg-primary/10" : "text-foreground",
				highlight && !active && "text-primary",
			)}
		>
			{icon}
			<span className="truncate">{label}</span>
		</button>
	);
}

/** True on phones (narrow screens), where the phone layout is used. */
export function useIsPhoneLayout(): boolean | null {
	const [phone, setPhone] = useState<boolean | null>(null);
	useEffect(() => {
		const query = window.matchMedia("(max-width: 820px)");
		const update = () => setPhone(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);
	return phone;
}
