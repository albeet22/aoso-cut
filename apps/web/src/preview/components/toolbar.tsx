"use client";

import { useState, useEffect } from "react";
import { useEditor } from "@/editor/use-editor";
import { formatTimecode } from "opencut-wasm";
import { invokeAction } from "@/actions";
import { EditableTimecode } from "@/components/editable-timecode";
import { Button } from "@/components/ui/button";
import {
	FullScreenIcon,
	PauseIcon,
	PlayIcon,
} from "@hugeicons/core-free-icons";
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
	return (
		<div className="grid grid-cols-[1fr_auto_1fr] items-center pb-3 pt-5 px-5 max-[820px]:flex max-[820px]:gap-3 max-[820px]:overflow-x-auto max-[820px]:px-2 max-[820px]:pt-2 max-[820px]:pb-1 max-[820px]:[scrollbar-width:none] [&>*]:max-[820px]:shrink-0">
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
