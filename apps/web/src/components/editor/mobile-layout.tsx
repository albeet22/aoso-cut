// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import {
	Add01Icon,
	Cancel01Icon,
	ColorsIcon,
	TextSelectionIcon,
	Copy01Icon,
	CropIcon,
	PaintBrush01Icon,
	PaintBrush02Icon,
	UserIcon,
	DashboardSpeed01Icon,
	Delete02Icon,
	Edit02Icon,
	Mic01Icon,
	StopIcon,
	Scissor01Icon,
	SmileIcon,
	Tick02Icon,
	VolumeHighIcon,
	VoiceIcon,
	TransparencyIcon,
} from "@hugeicons/core-free-icons";
import { invokeAction } from "@/actions";
import { fitClipsToBeatsWithToast } from "@/beat-sync";
import { formatSeconds, useVoiceover } from "@/audio-effects/components/voiceover-button";
import { usePropertiesStore } from "@/components/editor/panels/properties/stores/properties-store";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import { AssetsView } from "@/components/editor/panels/assets";
import { type Tab, TAB_KEYS, tabs, useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { SafeProperties } from "@/components/editor/panels/properties/safe-properties";
import { PreviewPanel } from "@/preview/components";
import { Timeline } from "@/timeline/components";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { cn } from "@/utils/ui";
import { useEditor } from "@/editor/use-editor";
import { importFilesToTimeline } from "@/media/quick-import";
import { useTtsDraft } from "@/tts/draft";
import { ScrollRow } from "./scroll-row";
import { HistoryButtons, PlayButton } from "./transport";
import { AnimationToolIcon, CaptionsToolIcon, EffectsToolIcon, SoundsToolIcon, TextToolIcon, TransitionsToolIcon } from "./tool-icons";
import { useBackButton } from "@/android/back";
import { useTranscripts } from "@/text-edit/store";
import { useGlobalSearch } from "@/search/search-store";
import { ExportScreen } from "@/export/components/export-screen";
import { OPEN_TOOL_EVENT } from "./open-tool";
import { openCrop } from "@/crop/components/crop-dialog";
import { useLook } from "@/look/components/paste-look-dialog";
import { openClipEffects } from "@/fx/panel-mode";
import { isPhoneLayout, onPhoneLayoutChange, useIsWriting } from "@/utils/phone";
import { roundMediaTime, TICKS_PER_SECOND } from "@/wasm";

type Sheet = { kind: "tool"; tab: Tab } | { kind: "edit"; tab?: string } | null;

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

	// "Edit" is about the selected clip: it goes when nothing is selected.
	useEffect(() => {
		if (!hasSelection && sheet?.kind === "edit") setSheet(null);
	}, [hasSelection, sheet]);

	useShowEditedClip(sheet?.kind === "edit" || (sheet?.kind === "tool" && CLIP_TOOLS.includes(sheet.tab)));

	const openTool = (tab: Tab) => {
		setActiveTab(tab);
		setSheet((current) => (current?.kind === "tool" && current.tab === tab ? null : { kind: "tool", tab }));
	};

	// Closing the panel ends a search started from "Search everything".
	useEffect(() => {
		if (!sheet && useGlobalSearch.getState().query) useGlobalSearch.getState().clear();
	}, [sheet]);

	// The phone's Back button closes what's open before it leaves the editor.
	useBackButton(() => {
		if (sheet) {
			setSheet(null);
			return true;
		}
		if (hasSelection) {
			invokeAction("deselect-all");
			return true;
		}
		return false;
	});

	// A tool asked for from the timeline (the transition button on a cut).
	useEffect(() => {
		const open = (event: Event) => {
			const tab = (event as CustomEvent<Tab>).detail;
			setActiveTab(tab);
			setSheet({ kind: "tool", tab });
		};
		window.addEventListener(OPEN_TOOL_EVENT, open);
		return () => window.removeEventListener(OPEN_TOOL_EVENT, open);
	}, [setActiveTab]);

	const title = sheet?.kind === "tool" ? tabs[sheet.tab].label : sheet?.kind === "edit" ? "Edit" : "";
	const quickAdd = useQuickAdd();
	const writing = useIsWriting();
	const empty = useEditor((e) => (e.timeline.getTotalDuration() as number) <= 0);

	return (
		// Turned on its side, the timeline stands beside the preview.
		<div
			className="relative flex size-full flex-col sideways:grid sideways:grid-cols-[44%_minmax(0,1fr)] sideways:grid-rows-[minmax(0,1fr)_auto]"
			data-mobile-layout
		>
			<ExportScreen />
			<div
				className={cn(
					"shrink-0 sideways:h-auto sideways:min-h-0",
					// While writing, the play buttons are behind the sheet: all that is seen is the video.
					writing && sheet ? "h-[calc(34%+3.25rem)]" : sheet ? "h-[40%] min-h-[220px]" : "h-[47%] min-h-[220px]",
				)}
			>
				<PreviewPanel {...preview} />
			</div>
			<div className="relative min-h-0 flex-1">
				<Timeline />
				{empty ? (
					// A new project: one clear way to start.
					<div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-6 text-center" data-rtl-region>
						<button
							type="button"
							onClick={quickAdd.open}
							disabled={quickAdd.busy}
							className="bg-primary text-primary-foreground flex h-14 items-center gap-2.5 rounded-lg px-6 text-base font-semibold active:opacity-80"
						>
							<HugeiconsIcon icon={Add01Icon} className="size-5" />
							<span>Add videos and photos</span>
						</button>
						<p className="text-muted-foreground text-sm">Or start with a tool below</p>
					</div>
				) : (
					<button
						type="button"
						aria-label="Add videos and photos"
						onClick={quickAdd.open}
						disabled={quickAdd.busy}
						className="bg-primary text-primary-foreground absolute end-3 bottom-3 z-20 flex size-12 items-center justify-center rounded-lg shadow-lg active:opacity-80"
					>
						<HugeiconsIcon icon={Add01Icon} className="size-6" />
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
			{/* Over the keyboard there is room for what is being written, not for the tools. */}
			{writing ? null : hasSelection && sheet?.kind !== "tool" ? (
				<ClipActions
					onEdit={(tab) => setSheet({ kind: "edit", tab })}
					onTool={(tab) => setSheet({ kind: "tool", tab })}
					onDone={() => {
						setSheet(null);
						invokeAction("deselect-all");
					}}
				/>
			) : (
			<ScrollRow
				className="bg-background flex h-[72px] shrink-0 items-stretch overflow-x-auto border-t px-1 [scrollbar-width:none]"
				label="Tools"
				nudgeKey="aoso-tools-nudged"
				data-phone-tools
				data-rtl-region
			>
				<VoiceButton />
				{TAB_KEYS.map((key) => {
					const Icon = tabs[key].icon;
					return (
						<ToolButton
							key={key}
							label={tabs[key].label}
							icon={<Icon className="size-6" />}
							active={sheet?.kind === "tool" && sheet.tab === key}
							opens
							onClick={() => openTool(key)}
						/>
					);
				})}
			</ScrollRow>
			)}
			{sheet && (
				<div
					className={cn(
						"bg-background absolute inset-x-0 z-40 flex flex-col rounded-t-xl border-t shadow-[0_-12px_32px_rgba(0,0,0,0.35)] sideways:right-0 sideways:left-[44%] sideways:rounded-none sideways:shadow-none",
						writing ? "bottom-0 h-[66%] sideways:h-full" : "bottom-[72px] h-[58%] sideways:h-[calc(100%-72px)]",
					)}
					data-mobile-sheet
				>
					<div className="flex h-12 shrink-0 items-center justify-between ps-4 pe-2" data-rtl-region>
						<span className="me-auto text-base font-semibold">{title}</span>
						{/* The panel lies over the bar that has these. */}
						<span className="flex items-center sideways:hidden">
							<HistoryButtons className="size-10" iconClassName="!size-5" />
							<PlayButton className="size-10" iconClassName="!size-5" />
						</span>
						<button
							type="button"
							aria-label="Close"
							className="hover:bg-accent flex size-10 items-center justify-center rounded-md"
							onClick={() => setSheet(null)}
						>
							<HugeiconsIcon icon={Cancel01Icon} className="size-5" />
						</button>
					</div>
					<div className="min-h-0 flex-1 overflow-hidden" data-rtl-region>
						{sheet.kind === "tool" ? <AssetsView tab={sheet.tab} /> : <SafeProperties />}
					</div>
				</div>
			)}
		</div>
	);
}

/** Records your voice while the video plays (you hear it as you speak). */
function VoiceButton() {
	const voice = useVoiceover();
	const recording = voice.state === "recording";
	return (
		<button
			type="button"
			disabled={voice.state === "starting" || voice.state === "saving"}
			onClick={() => void (recording ? voice.stop() : voice.start())}
			className={cn(
				"flex min-w-[4.25rem] shrink-0 flex-col items-center justify-center gap-1.5 px-1 text-xs",
				recording ? "bg-destructive text-white" : "text-foreground",
			)}
		>
			<HugeiconsIcon icon={recording ? StopIcon : Mic01Icon} className="size-6" />
			<span dir="ltr">{recording ? formatSeconds(voice.elapsed) : "Voice"}</span>
			{recording && (
				<span className="bg-white/30 relative -mt-0.5 h-0.5 w-10 overflow-hidden">
					<span className="absolute inset-y-0 left-0 bg-white" style={{ width: `${Math.round(voice.level * 100)}%` }} />
				</span>
			)}
		</button>
	);
}

/** One of our own drawings, or one from the icon library. */
function ActionIcon({ icon: Icon, className }: { icon: ClipAction["icon"]; className?: string }) {
	return typeof Icon === "function" ? <Icon className={className} /> : <HugeiconsIcon icon={Icon} className={className} />;
}

/** The tools that change the selected clip instead of adding something. */
const CLIP_TOOLS: Tab[] = ["effects", "transitions", "animation", "adjustment"];

/** While a clip is being changed the preview shows it, not another part of the video. */
function useShowEditedClip(isEditing: boolean) {
	const editor = useEditor();
	const { selectedElements } = useElementSelection();
	const only = selectedElements.length === 1 ? selectedElements[0] : null;
	const trackId = only?.trackId;
	const elementId = only?.elementId;
	useEffect(() => {
		if (!isEditing || !trackId || !elementId || editor.playback.getIsPlaying()) return;
		const [found] = editor.timeline.getElementsWithTracks({ elements: [{ trackId, elementId }] });
		if (!found || found.element.type === "audio") return;
		const { startTime, duration } = found.element;
		const now = editor.playback.getCurrentTime();
		if (now >= startTime && now < startTime + duration) return;
		// A little after its start: what comes in slowly can be seen there.
		editor.playback.seek({ time: roundMediaTime({ time: startTime + Math.min(duration / 2, TICKS_PER_SECOND) }) });
	}, [editor, isEditing, trackId, elementId]);
}

type ClipAction = { id: string; label: string; icon: typeof Add01Icon | typeof EffectsToolIcon; run: () => void; danger?: boolean };

/**
 * The row of quick actions shown while a clip is selected, like phone
 * editors: Done, split at the playhead, speed, volume, delete, all
 * properties, then everything else that can be done to it.
 */
function ClipActions({ onEdit, onTool, onDone }: { onEdit: (tab?: string) => void; onTool: (tab: Tab) => void; onDone: () => void }) {
	const { selectedElements } = useElementSelection();
	const type = useEditor((e) => e.timeline.getElementsWithTracks({ elements: selectedElements })[0]?.element.type ?? null);
	const setTab = usePropertiesStore((s) => s.setActiveTab);
	const editor = useEditor();
	const openTab = (tabId: string) => {
		if (type) setTab({ elementType: type, tabId });
		onEdit(tabId);
	};
	const hasMedia = type === "video" || type === "audio";
	const isVisual = type === "video" || type === "image";
	const isLayer = isVisual || type === "text" || type === "sticker" || type === "graphic";
	/** Sends the selected text to "Text to speech", to be spoken where the text starts. */
	const readAloud = () => {
		const texts = editor.timeline
			.getElementsWithTracks({ elements: selectedElements })
			.map(({ element }) => element)
			.filter((element) => element.type === "text")
			.sort((a, b) => a.startTime - b.startTime);
		const text = texts.map((element) => String((element.params as { content?: unknown }).content ?? "").trim()).filter(Boolean).join("\n");
		if (!text) return;
		useTtsDraft.getState().set(text, texts[0].startTime);
		onTool("sounds");
	};
	const hasLook = useLook((state) => state.from !== null);
	const crop = () => {
		const [found] = editor.timeline.getElementsWithTracks({ elements: selectedElements });
		if (found?.element.type === "video" || found?.element.type === "image") openCrop({ trackId: found.track.id, element: found.element });
	};
	// What is needed most is in sight without scrolling.
	const actions: ClipAction[] = [
		{ id: "split", label: "Split", icon: Scissor01Icon, run: () => invokeAction("split") },
		...(type === "text" ? [{ id: "text", label: "Text", icon: TextToolIcon, run: () => openTab("text") }] : []),
		...(hasMedia ? [{ id: "speed", label: "Speed", icon: DashboardSpeed01Icon, run: () => openTab("speed") }] : []),
		...(hasMedia ? [{ id: "volume", label: "Volume", icon: VolumeHighIcon, run: () => openTab("audio") }] : []),
		{ id: "delete", label: "Delete", icon: Delete02Icon, run: () => invokeAction("delete-selected"), danger: true },
		{ id: "edit", label: "Edit", icon: Edit02Icon, run: () => onEdit() },
		...(isLayer ? [{ id: "animation", label: "Animation", icon: AnimationToolIcon, run: () => onTool("animation") }] : []),
		...(type === "video" || type === "image" || type === "sticker" || type === "graphic"
			? [{ id: "transitions", label: "Transitions", icon: TransitionsToolIcon, run: () => onTool("transitions") }]
			: []),
		...(isVisual ? [{ id: "crop", label: "Crop", icon: CropIcon, run: crop }] : []),
		...(isVisual ? [{ id: "color", label: "Color", icon: ColorsIcon, run: () => openTab("color") }] : []),
		...(type === "text"
			? [
					{
						id: "transparency",
						label: "Transparency",
						icon: TransparencyIcon,
						run: () => {
							openTab("text");
							setTimeout(() => document.querySelector("[data-text-transparency]")?.scrollIntoView({ block: "center", behavior: "smooth" }), 450);
						},
					},
				]
			: []),
		...(type === "text" ? [{ id: "read-aloud", label: "Read aloud", icon: VoiceIcon, run: () => readAloud() }] : []),
		...(isVisual ? [{ id: "retouch", label: "Retouch", icon: SmileIcon, run: () => openClipEffects("skin") }] : []),
		...(isLayer
			? [{ id: "effects", label: "Effects", icon: EffectsToolIcon, run: () => (isVisual || type === "sticker" || type === "text" ? openClipEffects() : openTab("effects")) }]
			: []),
		...(type === "video" || type === "image" ? [{ id: "cutout", label: "Cutout", icon: UserIcon, run: () => openTab("chroma") }] : []),
		...(type === "video" || type === "audio" ? [{ id: "captions", label: "Captions", icon: CaptionsToolIcon, run: () => { useTranscripts.getState().setView("captions"); onTool("captions"); } }] : []),
		...(type === "video" || type === "audio" ? [{ id: "edit-by-text", label: "Edit by text", icon: TextSelectionIcon, run: () => { useTranscripts.getState().setView("text"); onTool("captions"); } }] : []),
		...(type === "audio" ? [{ id: "beats", label: "Beat sync", icon: SoundsToolIcon, run: () => void fitClipsToBeatsWithToast(editor) }] : []),
		...(isLayer || type === "audio" ? [{ id: "copy-look", label: "Copy look", icon: PaintBrush02Icon, run: () => invokeAction("copy-look") }] : []),
		...(hasLook && type !== "effect" ? [{ id: "paste-look", label: "Paste look", icon: PaintBrush01Icon, run: () => invokeAction("paste-look") }] : []),
		{ id: "duplicate", label: "Duplicate", icon: Copy01Icon, run: () => invokeAction("duplicate-selected") },
	];
	return (
		<ScrollRow
			className="bg-background flex h-[72px] shrink-0 items-stretch overflow-x-auto border-t px-1 [scrollbar-width:none]"
			label="Clip actions"
			data-clip-actions
			data-rtl-region
		>
			<ToolButton label="Done" icon={<HugeiconsIcon icon={Tick02Icon} className="size-6" />} active onClick={onDone} />
			{actions.map((action) => (
				<ToolButton
					key={action.id}
					label={action.label}
					icon={<ActionIcon icon={action.icon} className={cn("size-6", action.danger && "text-destructive")} />}
					active={false}
					onClick={action.run}
				/>
			))}
		</ScrollRow>
	);
}

function ToolButton({
	label,
	icon,
	active,
	opens = false,
	onClick,
}: {
	label: string;
	icon: React.ReactNode;
	active: boolean;
	/** It opens a panel, and shows whether that panel is open. */
	opens?: boolean;
	onClick: () => void;
}) {
	// A tool opened from elsewhere (the search, a cut) shows in the row too.
	const button = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (opens && active) button.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
	}, [opens, active]);
	return (
		<button
			ref={button}
			type="button"
			aria-pressed={opens ? active : undefined}
			onClick={onClick}
			className={cn(
				// Room for the arrows at the row's ends when it scrolls into view.
				"flex min-w-[4.25rem] shrink-0 scroll-mx-10 flex-col items-center justify-center gap-1.5 px-1 text-xs",
				active ? "bg-accent text-foreground font-semibold" : "text-foreground/85",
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
function useQuickAdd() {
	const editor = useEditor();
	const inputRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);

	const add = async (files: File[]) => {
		setBusy(true);
		try {
			await importFilesToTimeline({ editor, files });
		} catch (error) {
			console.error("Couldn't add the files:", error);
		} finally {
			setBusy(false);
		}
	};

	return { inputRef, busy, add, open: () => inputRef.current?.click() };
}

/** True on phones (narrow screens), where the phone layout is used. */
export function useIsPhoneLayout(): boolean | null {
	const [phone, setPhone] = useState<boolean | null>(null);
	useEffect(() => {
		const update = () => setPhone(isPhoneLayout());
		update();
		return onPhoneLayoutChange(update);
	}, []);
	return phone;
}
