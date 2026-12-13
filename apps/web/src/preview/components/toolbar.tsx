"use client";

import { useState, useEffect } from "react";
import { useEditor } from "@/editor/use-editor";
import { formatTimecode } from "opencut-wasm";
import { invokeAction } from "@/actions";
import { EditableTimecode } from "@/components/editable-timecode";
import { Button } from "@/components/ui/button";
import {
	ArrowTurnBackwardIcon,
	ArrowTurnForwardIcon,
	FullScreenIcon,
	MoreHorizontalIcon,
	PauseIcon,
	PlayIcon,
} from "@hugeicons/core-free-icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useIsPhone, usePhoneUi } from "@/components/editor/phone-ui-store";
import { mediaTimeToSeconds } from "@/wasm";
import { HugeiconsIcon } from "@hugeicons/react";
import { Separator } from "@/components/ui/separator";
import {
	Select,
	SelectTrigger,
	SelectContent,
	SelectItem,
	SelectSeparator,
} from "@/components/ui/select";
import { PREVIEW_ZOOM_PRESETS } from "@/preview/zoom";
import { usePreviewViewport } from "./preview-viewport";
import { GridPopover } from "./guide-popover";
import { usePreviewStore } from "@/preview/preview-store";
import { DrawButton } from "@/graphics/components/draw-tool";
import { PreviewQualityButton } from "./quality-button";
import { SaveFrameButton } from "@/export/components/images-section";
import { ScopesButton } from "@/scopes/components/scopes-panel";
import type { MediaTime } from "@/wasm";

export function PreviewToolbar({
	onToggleFullscreen,
}: {
	onToggleFullscreen: () => void;
}) {
	// Only one bar is mounted: both keep a running clock.
	const phone = useIsPhone();
	if (phone) return <PhonePreviewBar onToggleFullscreen={onToggleFullscreen} />;
	return (
		<>
		<div className="grid grid-cols-[1fr_auto_1fr] items-center pb-3 pt-5 px-5">
			<TimecodeDisplay />
			<PlayPauseButton />
			<div className="justify-self-end flex items-center gap-2.5">
				<PreviewQualityButton />
				<SaveFrameButton />
				<ScopesButton />
				<DrawButton />
				<Separator orientation="vertical" className="h-4" />
				<RatioSelect />
				<Separator orientation="vertical" className="h-4" />
				<ZoomSelect />
				<Separator orientation="vertical" className="h-4" />
				{/* v0.4.0 */}
				{/* <GridPopover>
					<Button
						variant={activeGuideDefinition ? "secondary" : "text"}
						size="icon"
					>
						{activeGuideDefinition ? (
							activeGuideDefinition.renderTriggerIcon()
						) : (
							<HugeiconsIcon icon={GridTableIcon} />
						)}
					</Button>
				</GridPopover> */}
				<Button variant="text" onClick={onToggleFullscreen} aria-label="Full screen" title="Full screen">
					<HugeiconsIcon icon={FullScreenIcon} />
				</Button>
			</div>
		</div>
		</>
	);
}

/** m:ss (or h:mm:ss) for the phone bar. */
function shortTime(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const ss = String(s % 60).padStart(2, "0");
	return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function PhoneTime() {
	const editor = useEditor();
	const total = useEditor((e) => e.timeline.getTotalDuration());
	const [now, setNow] = useState<MediaTime>(() => editor.playback.getCurrentTime());
	useEffect(() => {
		const a = editor.playback.onUpdate(setNow);
		const b = editor.playback.onSeek(setNow);
		return () => {
			a();
			b();
		};
	}, [editor.playback]);
	return (
		<span className="text-muted-foreground font-mono text-xs tabular-nums whitespace-nowrap" dir="ltr" data-phone-time>
			<span className="text-foreground">{shortTime(mediaTimeToSeconds({ time: now }))}</span>
			{` / ${shortTime(mediaTimeToSeconds({ time: total }))}`}
		</span>
	);
}

/**
 * The phone's bar under the preview, like CapCut's: undo and redo, the time,
 * a big play button, then "More" (the less used preview tools) and full screen.
 */
function PhonePreviewBar({ onToggleFullscreen }: { onToggleFullscreen: () => void }) {
	const isPlaying = useEditor((e) => e.playback.getIsPlaying());
	const canUndo = useEditor((e) => e.command.canUndo());
	const canRedo = useEditor((e) => e.command.canRedo());
	const timelineTools = usePhoneUi((s) => s.timelineTools);
	const setTimelineTools = usePhoneUi((s) => s.setTimelineTools);
	return (
		<div className="grid grid-cols-[1fr_auto_1fr] items-center px-2 py-1.5" dir="ltr" data-phone-preview-bar>
			<div className="flex items-center gap-0.5">
				<Button variant="text" size="icon" className="size-10" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={() => invokeAction("undo")}>
					<HugeiconsIcon icon={ArrowTurnBackwardIcon} className="!size-6" />
				</Button>
				<Button variant="text" size="icon" className="size-10" aria-label="Redo" title="Redo" disabled={!canRedo} onClick={() => invokeAction("redo")}>
					<HugeiconsIcon icon={ArrowTurnForwardIcon} className="!size-6" />
				</Button>
				<PhoneTime />
			</div>
			<Button
				variant="text"
				size="icon"
				className="size-12"
				aria-label={isPlaying ? "Pause" : "Play"}
				title={isPlaying ? "Pause" : "Play"}
				onClick={() => invokeAction("toggle-play")}
			>
				<HugeiconsIcon icon={isPlaying ? PauseIcon : PlayIcon} className="!size-8" />
			</Button>
			<div className="flex items-center justify-end gap-0.5">
				<Popover>
					<PopoverTrigger asChild>
						<Button variant="text" size="icon" className="size-10" aria-label="More preview tools" title="More">
							<HugeiconsIcon icon={MoreHorizontalIcon} className="!size-6" />
						</Button>
					</PopoverTrigger>
					<PopoverContent align="end" className="flex w-72 flex-col gap-3 p-3" data-rtl-region>
						<div className="flex flex-wrap items-center gap-2">
							<PreviewQualityButton />
							<SaveFrameButton />
							<ScopesButton />
							<DrawButton />
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<RatioSelect />
							<ZoomSelect />
						</div>
						<label className="flex items-center justify-between gap-3 text-sm">
							<span>Show timeline tools</span>
							<span dir="ltr" className="flex">
								<Switch
									checked={timelineTools}
									onCheckedChange={setTimelineTools}
									aria-label="Show timeline tools"
									className="data-[state=unchecked]:bg-muted-foreground/40"
								/>
							</span>
						</label>
					</PopoverContent>
				</Popover>
				<Button variant="text" size="icon" className="size-10" onClick={onToggleFullscreen} aria-label="Full screen" title="Full screen">
					<HugeiconsIcon icon={FullScreenIcon} className="!size-6" />
				</Button>
			</div>
		</div>
	);
}

function TimecodeDisplay() {
	const editor = useEditor();
	const totalDuration = useEditor((e) => e.timeline.getTotalDuration());
	const fps = useEditor((e) => e.project.getActive().settings.fps);
	const [currentTime, setCurrentTime] = useState<MediaTime>(() =>
		editor.playback.getCurrentTime(),
	);

	useEffect(() => {
		const unsubscribeUpdate = editor.playback.onUpdate(setCurrentTime);
		const unsubscribeSeek = editor.playback.onSeek(setCurrentTime);
		return () => {
			unsubscribeUpdate();
			unsubscribeSeek();
		};
	}, [editor.playback]);

	return (
		<div className="flex items-center">
			<EditableTimecode
				time={currentTime}
				duration={totalDuration}
				format="HH:MM:SS:FF"
				fps={fps}
				onTimeChange={({ time }) => editor.playback.seek({ time })}
				className="text-center"
			/>
			<span className="text-muted-foreground px-2 font-mono text-xs">/</span>
			<span className="text-muted-foreground font-mono text-xs">
				{formatTimecode({
					time: totalDuration,
					format: "HH:MM:SS:FF",
					rate: fps,
				})}
			</span>
		</div>
	);
}

const RATIO_OPTIONS = [
	{ id: "16:9", label: "16:9", hint: "YouTube", width: 1920, height: 1080 },
	{ id: "9:16", label: "9:16", hint: "TikTok, Reels, Shorts", width: 1080, height: 1920 },
	{ id: "1:1", label: "1:1", hint: "Instagram post", width: 1080, height: 1080 },
	{ id: "4:5", label: "4:5", hint: "Instagram portrait", width: 1080, height: 1350 },
	{ id: "4:3", label: "4:3", hint: "Classic", width: 1440, height: 1080 },
	{ id: "21:9", label: "21:9", hint: "Cinema", width: 2520, height: 1080 },
] as const;

/** Canvas shape, like CapCut's Ratio button; empty space can show a blurred copy. */
function RatioSelect() {
	const editor = useEditor();
	const canvas = useEditor((e) => e.project.getActive().settings.canvasSize);
	const background = useEditor((e) => e.project.getActive().settings.background);
	const current = RATIO_OPTIONS.find(
		(option) => option.width * canvas.height === option.height * canvas.width,
	);
	const isBlur = background.type === "blur";

	const onValueChange = (value: string) => {
		if (value === "blur") {
			editor.project.updateSettings({
				settings: {
					background: isBlur
						? { type: "color", color: "#000000" }
						: { type: "blur", blurIntensity: 200 },
				},
			});
			return;
		}
		const option = RATIO_OPTIONS.find((item) => item.id === value);
		if (!option) return;
		editor.project.updateSettings({
			settings: {
				canvasSize: { width: option.width, height: option.height },
				canvasSizeMode: "preset",
			},
		});
	};

	return (
		<Select value={current?.id ?? ""} onValueChange={onValueChange}>
			<SelectTrigger className="tabular-nums" title="Aspect ratio">
				{current?.label ?? `${canvas.width}×${canvas.height}`}
			</SelectTrigger>
			<SelectContent>
				{RATIO_OPTIONS.map((option) => (
					<SelectItem key={option.id} value={option.id}>
						<span className="tabular-nums">{option.label}</span>
						<span className="text-muted-foreground ml-2 text-xs">{option.hint}</span>
					</SelectItem>
				))}
				<SelectSeparator />
				<SelectItem value="blur">
					{isBlur ? "✓ Blurred background" : "Blurred background"}
				</SelectItem>
			</SelectContent>
		</Select>
	);
}

function ZoomSelect() {
	const { isAtFit, zoomPercent, fitToScreen, setViewportPercent } =
		usePreviewViewport();

	const displayLabel = isAtFit ? "Fit" : `${zoomPercent}%`;

	const onValueChange = (value: string) => {
		if (value === "fit") {
			fitToScreen();
		} else {
			setViewportPercent({ percent: Number(value) });
		}
	};

	return (
		<Select
			value={isAtFit ? "fit" : String(zoomPercent)}
			onValueChange={onValueChange}
		>
			<SelectTrigger className="tabular-nums">{displayLabel}</SelectTrigger>
			<SelectContent>
				<SelectItem value="fit">Fit</SelectItem>
				<SelectSeparator />
				{PREVIEW_ZOOM_PRESETS.map((preset) => (
					<SelectItem key={preset} value={String(preset)}>
						{preset}%
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

function PlayPauseButton() {
	const isPlaying = useEditor((e) => e.playback.getIsPlaying());

	return (
		<Button
			variant="text"
			size="icon"
			aria-label={isPlaying ? "Pause" : "Play"}
			title={isPlaying ? "Pause" : "Play"}
			onClick={() => invokeAction("toggle-play")}
		>
			<HugeiconsIcon icon={isPlaying ? PauseIcon : PlayIcon} />
		</Button>
	);
}
