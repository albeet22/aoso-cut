// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Add01Icon, Cancel01Icon, Edit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import { AssetsView } from "@/components/editor/panels/assets";
import { type Tab, TAB_KEYS, tabs, useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { PropertiesPanel } from "@/components/editor/panels/properties";
import { PreviewPanel } from "@/preview/components";
import { Timeline } from "@/timeline/components";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { cn } from "@/utils/ui";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import { showMediaUploadToast } from "@/media/upload-toast";
import { DEFAULT_NEW_ELEMENT_DURATION } from "@/timeline/creation";
import { buildElementFromMedia } from "@/timeline/element-utils";
import type { MediaAsset } from "@/media/types";
import type { EditorCore } from "@/core";
import { mediaTimeFromSeconds, roundMediaTime } from "@/wasm";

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
	// Clips just added with "+" are selected too; that should not open Edit.
	const quietUntil = useRef(0);

	// Selecting a clip shows its properties, the way phone editors do.
	useEffect(() => {
		if (selectedElements.length > 0 && lastCount.current === 0 && sheet === null && Date.now() > quietUntil.current) setSheet({ kind: "edit" });
		if (selectedElements.length === 0 && sheet?.kind === "edit") setSheet(null);
		lastCount.current = selectedElements.length;
	}, [selectedElements.length, sheet]);

	const openTool = (tab: Tab) => {
		setActiveTab(tab);
		setSheet((current) => (current?.kind === "tool" && current.tab === tab ? null : { kind: "tool", tab }));
	};

	const title = sheet?.kind === "tool" ? tabs[sheet.tab].label : sheet?.kind === "edit" ? "Edit" : "";
	const quickAdd = useQuickAdd(() => {
		quietUntil.current = Date.now() + 2000;
	});
	const empty = useEditor((e) => (e.timeline.getTotalDuration() as number) <= 0);

	return (
		<div className="relative flex size-full flex-col gap-1" data-mobile-layout>
			<div className="h-[36%] min-h-[180px] shrink-0 px-1">
				<PreviewPanel {...preview} />
			</div>
			<div className="relative min-h-0 flex-1 px-1">
				<Timeline />
				{empty ? (
					// A new project: one clear way to start.
					<div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-6 text-center">
						<button
							type="button"
							onClick={quickAdd.open}
							disabled={quickAdd.busy}
							className="bg-primary text-primary-foreground flex items-center gap-2 rounded-2xl px-6 py-4 text-base font-semibold shadow-lg active:scale-95"
						>
							<HugeiconsIcon icon={Add01Icon} className="size-6" />
							<span>Add videos and photos</span>
						</button>
						<p className="text-muted-foreground text-sm">Or choose text, stickers, sounds and more from the tools below</p>
					</div>
				) : (
					<button
						type="button"
						aria-label="Add videos and photos"
						onClick={quickAdd.open}
						disabled={quickAdd.busy}
						className="bg-primary text-primary-foreground absolute end-3 bottom-3 z-20 flex size-14 items-center justify-center rounded-full shadow-lg active:scale-95"
					>
						<HugeiconsIcon icon={Add01Icon} className="size-7" />
					</button>
				)}
				<input
					ref={quickAdd.inputRef}
					type="file"
					accept="image/*,video/*,audio/*"
					multiple
					className="hidden"
					onChange={(event) => {
						const files = Array.from(event.target.files ?? []);
						event.target.value = "";
						void quickAdd.add(files);
					}}
				/>
			</div>
			<nav
				className="bg-background flex h-[76px] shrink-0 items-stretch gap-1 overflow-x-auto border-t px-1 py-1 [scrollbar-width:none]"
				aria-label="Tools"
				data-rtl-region
			>
				<ToolButton
					label="Edit"
					icon={<HugeiconsIcon icon={Edit02Icon} className="size-6" />}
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
							icon={<Icon className="size-6" />}
							active={sheet?.kind === "tool" && sheet.tab === key}
							onClick={() => openTool(key)}
						/>
					);
				})}
			</nav>
			{sheet && (
				<div
					className="bg-background absolute inset-x-0 bottom-[76px] z-40 flex h-[58%] flex-col rounded-t-2xl border-t shadow-[0_-8px_30px_rgba(0,0,0,0.25)]"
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
				"flex min-w-[72px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-medium",
				active ? "text-primary bg-primary/10" : "text-foreground",
				highlight && !active && "text-primary",
			)}
		>
			{icon}
			<span className="truncate">{label}</span>
		</button>
	);
}

/**
 * The phone's "+" button: pick videos, photos or sounds; they are imported and
 * put on the timeline in order (pictures one after another, sounds below).
 */
function useQuickAdd(beforeInsert: () => void) {
	const editor = useEditor();
	const inputRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);

	const add = async (files: File[]) => {
		const project = editor.project.getActive();
		if (!project || files.length === 0) return;
		setBusy(true);
		try {
			await showMediaUploadToast({
				filesCount: files.length,
				promise: async () => {
					const processed = await processMediaAssets({ files, onProgress: () => {} });
					const added: MediaAsset[] = [];
					for (const asset of processed) {
						const saved = await editor.media.addMediaAsset({ projectId: project.metadata.id, asset });
						if (saved) added.push(saved);
					}
					beforeInsert();
					for (const asset of added) appendToTimeline(editor, asset);
					return { uploadedCount: processed.length, assetNames: processed.map((asset) => asset.name) };
				},
			});
		} catch (error) {
			console.error("Couldn't add the files:", error);
		} finally {
			setBusy(false);
		}
	};

	return { inputRef, busy, add, open: () => inputRef.current?.click() };
}

function appendToTimeline(editor: EditorCore, asset: MediaAsset) {
	const duration = asset.duration != null ? mediaTimeFromSeconds({ seconds: asset.duration }) : DEFAULT_NEW_ELEMENT_DURATION;
	const main = editor.scenes.getActiveScene().tracks.main;
	const mainEnd = main.elements.reduce((end, el) => Math.max(end, (el.startTime as number) + (el.duration as number)), 0);
	const isAudio = asset.type === "audio";
	const element = buildElementFromMedia({
		mediaId: asset.id,
		mediaType: asset.type,
		name: asset.name,
		duration,
		startTime: roundMediaTime({ time: isAudio ? 0 : mainEnd }),
	});
	editor.timeline.insertElement({
		element,
		placement: isAudio ? { mode: "auto" } : { mode: "explicit", trackId: main.id },
	});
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
