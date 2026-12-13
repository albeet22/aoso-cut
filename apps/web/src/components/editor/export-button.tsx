"use client";

import { folderPicker, savePicker } from "@/utils/file-pickers";
import { TICKS_PER_SECOND } from "@/wasm";
import { bitrateFor } from "@/services/renderer/scene-exporter";
import { useEffect, useRef, useState } from "react";
import type { FitMode } from "@/export/adapt";
import { CoverDialog } from "@/thumbnail/components/cover-dialog";
import { isQueueRunning, queueExport, useExportQueue } from "@/export/queue";
import { ExportQueueIndicator } from "@/export/components/queue-indicator";
import { ImagesSection } from "@/export/components/images-section";
import { pickDesktopTarget } from "@/export/desktop-file";
import { ShareDialog, useShare } from "@/export/components/share-dialog";
import { useExportScreen } from "@/export/export-screen-store";
import { getAndroid } from "@/android/bridge";
import { InterchangeSection } from "@/export/components/interchange-section";
import { ChaptersDialog } from "@/chapters/components/chapters-dialog";
import { toast } from "sonner";
import { TransitionTopIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/utils/ui";
import {
	getExportMimeType,
	getExportFileExtension,
	downloadBuffer,
} from "@/export";
import { Check, Copy, Download, RotateCcw } from "lucide-react";
import {
	AUDIO_ONLY_FORMATS,
	EXPORT_FORMAT_VALUES,
	EXPORT_QUALITY_VALUES,
	type ExportFormat,
	type ExportQuality,
} from "@/export";
import {
	Section,
	SectionContent,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { useEditor } from "@/editor/use-editor";
import { DEFAULT_EXPORT_OPTIONS } from "@/export/defaults";
import { exportSizeFor } from "@/services/renderer/scene-exporter";
import {
	canvasForPreset,
	matchesAspect,
	PLATFORM_PRESETS,
	type PlatformPreset,
} from "@/export/platform-presets";

const RESOLUTION_OPTIONS = [
	{ value: "project", label: "Project size" },
	{ value: "2160", label: "4K" },
	{ value: "1080", label: "1080p" },
	{ value: "720", label: "720p" },
	{ value: "480", label: "480p" },
];

const BATCH_SHAPES = [
	{ id: "16:9", hint: "YouTube", width: 16, height: 9 },
	{ id: "9:16", hint: "TikTok, Reels, Shorts", width: 9, height: 16 },
	{ id: "1:1", hint: "Square post", width: 1, height: 1 },
	{ id: "4:5", hint: "Instagram portrait", width: 4, height: 5 },
] as const;

/** Frame for a shape at the project's quality: its short side matches the project's. */
function batchCanvasSize(
	canvas: { width: number; height: number },
	shape: { width: number; height: number },
): { width: number; height: number } {
	const short = Math.min(canvas.width, canvas.height);
	const even = (n: number) => Math.round(n / 2) * 2;
	return shape.width >= shape.height
		? { width: even((short * shape.width) / shape.height), height: short }
		: { width: short, height: even((short * shape.height) / shape.width) };
}

function isExportFormat(value: string): value is ExportFormat {
	return EXPORT_FORMAT_VALUES.some((formatValue) => formatValue === value);
}

function isExportQuality(value: string): value is ExportQuality {
	return EXPORT_QUALITY_VALUES.some((qualityValue) => qualityValue === value);
}

export function ExportButton() {
	const [isExportPopoverOpen, setIsExportPopoverOpen] = useState(false);
	const editor = useEditor();
	const activeProject = useEditor((e) => e.project.getActiveOrNull());
	const hasProject = !!activeProject;

	const [coverOpen, setCoverOpen] = useState(false);
	const [chaptersOpen, setChaptersOpen] = useState(false);
	const handlePopoverOpenChange = ({ open }: { open: boolean }) => {
		if (!open && !isQueueRunning()) {
			editor.project.cancelExport();
			editor.project.clearExportState();
		}
		setIsExportPopoverOpen(open);
	};

	return (
		<>
		<ExportQueueIndicator />
		<Popover
			open={isExportPopoverOpen}
			onOpenChange={(open) => handlePopoverOpenChange({ open })}
		>
			<PopoverTrigger asChild>
				<button
					type="button"
					className={cn(
						"flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-[0.12rem] py-[0.12rem] text-white",
						hasProject ? "cursor-pointer" : "cursor-not-allowed opacity-50",
					)}
					onClick={hasProject ? () => setIsExportPopoverOpen(true) : undefined}
					disabled={!hasProject}
					onKeyDown={(event) => {
						if (hasProject && (event.key === "Enter" || event.key === " ")) {
							event.preventDefault();
							setIsExportPopoverOpen(true);
						}
					}}
				>
					<div className="relative flex items-center gap-1.5 rounded-[0.6rem] bg-linear-270 from-[#2567EC] to-[#37B6F7] px-4 py-1 shadow-[0_1px_3px_0px_rgba(0,0,0,0.65)]">
						<HugeiconsIcon icon={TransitionTopIcon} className="z-50 size-3.5" />
						<span className="z-50 text-[0.875rem]">Export</span>
						<div className="absolute top-0 left-0 z-10 flex size-full items-center justify-center rounded-[0.6rem] bg-linear-to-t from-white/0 to-white/50">
							<div className="absolute top-[0.08rem] z-50 h-[calc(100%-2px)] w-[calc(100%-2px)] rounded-[0.6rem] bg-linear-270 from-[#2567EC] to-[#37B6F7]"></div>
						</div>
					</div>
				</button>
			</PopoverTrigger>
			{hasProject && <ExportPopover onOpenChange={setIsExportPopoverOpen} onCover={() => setCoverOpen(true)} onChapters={() => setChaptersOpen(true)} />}
			{coverOpen && <CoverDialog isOpen={coverOpen} onOpenChange={setCoverOpen} />}
			{chaptersOpen && <ChaptersDialog isOpen={chaptersOpen} onOpenChange={setChaptersOpen} />}
			<ShareDialog />
		</Popover>
		</>
	);
}

function ExportPopover({
	onOpenChange,
	onCover,
	onChapters,
}: {
	onOpenChange: (open: boolean) => void;
	onCover: () => void;
	onChapters: () => void;
}) {
	const editor = useEditor();
	const activeProject = useEditor((e) => e.project.getActive());
	const exportState = useEditor((e) => e.project.getExportState());
	const queueRunning = useExportQueue((q) => q.jobs.some((j) => j.status === "running"));
	const { progress, result: exportResult } = exportState;
	// A background export doesn't take over this window.
	const isExporting = exportState.isExporting && !queueRunning;
	const [format, setFormat] = useState<ExportFormat>(
		DEFAULT_EXPORT_OPTIONS.format,
	);
	const [quality, setQuality] = useState<ExportQuality>(
		DEFAULT_EXPORT_OPTIONS.quality,
	);
	const [resolution, setResolution] = useState<string>("project");
	const [shouldIncludeAudio, setShouldIncludeAudio] = useState<boolean>(
		DEFAULT_EXPORT_OPTIONS.includeAudio ?? true,
	);
	const [platform, setPlatform] = useState<string | null>(null);
	const [batchShapes, setBatchShapes] = useState<string[]>([]);
	const [batchFit, setBatchFit] = useState<FitMode>("fill");
	const [batch, setBatch] = useState<{ index: number; total: number; label: string } | null>(null);
	const batchCancelled = useRef(false);
	const [hevcSupported, setHevcSupported] = useState<boolean | null>(null);
	useEffect(() => {
		let cancelled = false;
		void import("mediabunny")
			.then(({ canEncodeVideo }) =>
				canEncodeVideo("hevc", {
					width: activeProject?.settings.canvasSize.width ?? 1920,
					height: activeProject?.settings.canvasSize.height ?? 1080,
				}),
			)
			.then((ok) => {
				if (!cancelled) setHevcSupported(ok);
			})
			.catch(() => {
				if (!cancelled) setHevcSupported(false);
			});
		return () => {
			cancelled = true;
		};
	}, [activeProject?.settings.canvasSize.width, activeProject?.settings.canvasSize.height]);
	const platformPreset = PLATFORM_PRESETS.find((p) => p.id === platform) ?? null;

	const applyPlatform = (preset: PlatformPreset) => {
		if (platform === preset.id) {
			setPlatform(null);
			return;
		}
		setPlatform(preset.id);
		setFormat(preset.format);
		setQuality(preset.quality);
		setResolution(preset.resolution);
		setShouldIncludeAudio(true);
	};

	const [reviewWatermark, setReviewWatermark] = useState("DRAFT · FOR REVIEW");
	const [reviewTimecode, setReviewTimecode] = useState(true);

	/** Queues a light 720p MP4 with timecode and watermark. */
	const handleReviewExport = async () => {
		if (!activeProject) return;
		const filename = `${activeProject.metadata.name} (review).mp4`;
		let writable: WritableStream | undefined;
		const desktopTarget = await pickDesktopTarget(filename, ".mp4");
		if (desktopTarget === null) return;
		if (desktopTarget) writable = desktopTarget.writable;
		const picker = desktopTarget ? undefined : savePicker<(options: unknown) => Promise<{ createWritable: () => Promise<WritableStream> }>>();
		if (typeof picker === "function") {
			try {
				const handle = await picker({ suggestedName: filename, types: [{ description: "MP4 file", accept: { "video/mp4": [".mp4"] } }] });
				writable = await handle.createWritable();
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError") return;
				writable = undefined;
			}
		}
		queueExport(editor, {
			filename: desktopTarget?.name ?? filename,
			path: desktopTarget?.path,
			mimeType: "video/mp4",
			options: {
				format: "mp4",
				quality: "medium",
				fps: activeProject.settings.fps,
				includeAudio: true,
				writable,
				resolution: 720,
				tracks: editor.scenes.getActiveScene().tracks,
				background: activeProject.settings.background,
				review: { watermark: reviewWatermark, timecode: reviewTimecode },
			},
		});
		toast.success("Review copy queued", { description: "It exports in the background while you keep editing." });
		onOpenChange(false);
	};

	/** Queues an export of the timeline as it is now; editing can go on. */
	const handleBackgroundExport = async () => {
		if (!activeProject) return;
		const extension = getExportFileExtension({ format });
		const mimeType = getExportMimeType({ format });
		const filename = `${activeProject.metadata.name}${extension}`;
		let writable: WritableStream | undefined;
		const desktopTarget = await pickDesktopTarget(filename, extension);
		if (desktopTarget === null) return;
		if (desktopTarget) writable = desktopTarget.writable;
		const picker = desktopTarget ? undefined : savePicker<(options: unknown) => Promise<{ createWritable: () => Promise<WritableStream> }>>();
		if (typeof picker === "function") {
			try {
				const handle = await picker({
					suggestedName: filename,
					types: [{ description: `${format.toUpperCase()} file`, accept: { [mimeType]: [extension] } }],
				});
				writable = await handle.createWritable();
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError") return;
				writable = undefined;
			}
		}
		queueExport(editor, {
			filename: desktopTarget?.name ?? filename,
			path: desktopTarget?.path,
			mimeType,
			options: {
				format,
				quality,
				fps: activeProject.settings.fps,
				includeAudio: shouldIncludeAudio,
				writable,
				resolution: resolution === "project" ? null : Number(resolution),
				tracks: editor.scenes.getActiveScene().tracks,
				background: activeProject.settings.background,
			},
		});
		toast.success("Export queued", { description: "Keep editing; the progress shows next to the Export button." });
		onOpenChange(false);
	};

	const handleExport = async () => {
		if (!activeProject) return;

		const extension = getExportFileExtension({ format });
		const mimeType = getExportMimeType({ format });
		const filename = `${activeProject.metadata.name}${extension}`;

		// Ask where to save first, then write the video straight into that file:
		// no copy of the whole video in memory, so big exports (4GB+) work.
		let writable: WritableStream | undefined;
		const desktopTarget = await pickDesktopTarget(filename, extension);
		if (desktopTarget === null) return;
		if (desktopTarget) writable = desktopTarget.writable;
		const picker = desktopTarget ? undefined : savePicker<(options: unknown) => Promise<{
					createWritable: () => Promise<WritableStream>;
				}>>();
		if (typeof picker === "function") {
			const askedAt = performance.now();
			try {
				const handle = await picker({
					suggestedName: filename,
					types: [
						{
							description: `${format.toUpperCase()} file`,
							accept: { [mimeType]: [extension] },
						},
					],
				});
				writable = await handle.createWritable();
			} catch (error) {
				// Cancelled by the person. A "cancel" within half a second means the
				// dialog never showed (some phones): download instead of doing nothing.
				if (error instanceof DOMException && error.name === "AbortError" && performance.now() - askedAt > 500) {
					return;
				}
				console.warn("Save picker unavailable, falling back to download:", error);
				writable = undefined;
			}
		}

		// On a phone, a full-screen page shows how far it is (export-screen.tsx).
		const screen = document.querySelector("[data-mobile-layout]") ? useExportScreen.getState() : null;
		screen?.begin();
		const result = await editor.project.export({
			options: {
				format,
				quality,
				fps: activeProject.settings.fps,
				includeAudio: shouldIncludeAudio,
				writable,
				resolution: resolution === "project" ? null : Number(resolution),
			},
		});

		if (result.cancelled) {
			editor.project.clearExportState();
			screen?.close();
			return;
		}

		if (!result.success) {
			screen?.fail(result.error ?? "The video couldn't be made.");
			return;
		}

		if (result.success && result.savedToFile) {
			screen?.finish({ name: desktopTarget?.name ?? filename });
			toast.success("Export finished", { description: `Saved ${desktopTarget?.name ?? filename}` });
			editor.project.clearExportState();
			onOpenChange(false);
			if (!screen) useShare.getState().open({ name: desktopTarget?.name ?? filename, path: desktopTarget?.path });
			return;
		}

		if (result.success && result.buffer) {
			downloadBuffer({
				buffer: result.buffer,
				filename,
				mimeType,
			});
			// In a phone's browser the file is downloaded; the Android app reports its own saving.
			if (screen && !getAndroid()) screen.finish({ name: filename, where: "Downloads" });

			editor.project.clearExportState();
			onOpenChange(false);
			if (!screen) useShare.getState().open({ name: filename });
		}
	};

	const handleCancel = () => {
		batchCancelled.current = true;
		editor.project.cancelExport();
	};

	/** Exports the project once per chosen frame shape, into one folder. */
	const handleBatchExport = async () => {
		if (!activeProject) return;
		const shapes = BATCH_SHAPES.filter((shape) => batchShapes.includes(shape.id));
		if (shapes.length === 0) return;
		const extension = getExportFileExtension({ format });
		const mimeType = getExportMimeType({ format });
		const dirPicker = folderPicker<(options?: unknown) => Promise<{
					getFileHandle: (
						name: string,
						options: { create: boolean },
					) => Promise<{ createWritable: () => Promise<WritableStream> }>;
				}>>();
		let folder: Awaited<ReturnType<NonNullable<typeof dirPicker>>> | null = null;
		if (typeof dirPicker === "function") {
			try {
				folder = await dirPicker({ mode: "readwrite", id: "aoso-batch-export" });
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError") return;
				folder = null;
			}
		}
		batchCancelled.current = false;
		const saved: string[] = [];
		// On a phone the full-screen export page follows each video too.
		const screen = document.querySelector("[data-mobile-layout]") ? useExportScreen.getState() : null;
		screen?.begin();
		for (const [index, shape] of shapes.entries()) {
			if (batchCancelled.current) break;
			const size = batchCanvasSize(activeProject.settings.canvasSize, shape);
			const filename = `${activeProject.metadata.name} ${shape.id.replace(":", "x")}${extension}`;
			setBatch({ index, total: shapes.length, label: shape.id });
			screen?.setBatch({ index, total: shapes.length });
			let writable: WritableStream | undefined;
			if (folder) {
				const handle = await folder.getFileHandle(filename, { create: true });
				writable = await handle.createWritable();
			}
			const result = await editor.project.export({
				options: {
					format,
					quality,
					fps: activeProject.settings.fps,
					includeAudio: shouldIncludeAudio,
					writable,
					resolution: resolution === "project" ? null : Number(resolution),
					canvasSize: size,
					fit: batchFit,
				},
			});
			if (result.cancelled) break;
			if (!result.success) {
				setBatch(null);
				screen?.fail(result.error ?? "The video couldn't be made.");
				return;
			}
			if (result.buffer) downloadBuffer({ buffer: result.buffer, filename, mimeType });
			saved.push(filename);
		}
		setBatch(null);
		editor.project.clearExportState();
		if (screen) {
			const state = useExportScreen.getState();
			// Stopped part way: the page counts the videos that were saved.
			if (saved.length > 0) state.setBatch({ index: saved.length - 1, total: saved.length });
			if (saved.length === 0) state.close();
			// The Android app reports each video's saving itself; a phone's browser downloads them.
			else if (!getAndroid()) state.finish({ name: saved.join(" · "), where: "Downloads" });
		}
		if (saved.length > 0) {
			toast.success(`${saved.length} videos exported`, { description: saved.join(" · ") });
			onOpenChange(false);
		}
	};

	return (
		<PopoverContent className="bg-background mr-4 flex max-h-[calc(100dvh-5rem)] w-80 max-w-[calc(100vw-1rem)] flex-col overflow-y-auto p-0">
			{exportResult && !exportResult.success ? (
				<ExportError
					error={exportResult.error || "Unknown error occurred"}
					onRetry={handleExport}
				/>
			) : (
				<>
					<div className="flex items-center justify-between p-3 border-b">
						<h3 className="font-medium text-sm">
							{isExporting ? "Exporting project" : "Export project"}
						</h3>
						{!isExporting && !batch && (
							<div className="flex gap-1">
								<Button
									size="sm"
									variant="outline"
									onClick={() => {
										onOpenChange(false);
										onChapters();
									}}
								>
									Chapters…
								</Button>
								<Button
									size="sm"
									variant="outline"
									onClick={() => {
										onOpenChange(false);
										onCover();
									}}
								>
									Cover image…
								</Button>
							</div>
						)}
					</div>

					<div className="flex flex-col gap-4">
						{!isExporting && !batch && (
							<>
								<div className="flex flex-col">
									<div className="flex flex-col gap-2 p-3 pb-1">
										<span className="text-muted-foreground text-xs">Ready for</span>
										<div className="grid grid-cols-2 gap-1.5">
											{PLATFORM_PRESETS.map((preset) => (
												<button
													key={preset.id}
													type="button"
													title={preset.hint}
													aria-pressed={platform === preset.id}
													onClick={() => applyPlatform(preset)}
													className={cn(
														"rounded-md border px-1.5 py-1 text-left text-xs",
														platform === preset.id
															? "border-primary bg-primary/15 text-primary"
															: "border-border hover:bg-accent",
													)}
												>
													{preset.name}
												</button>
											))}
										</div>
										{platformPreset && (
											<p className="text-muted-foreground text-xs" dir="ltr">
												{platformPreset.hint}
											</p>
										)}
										{platformPreset &&
											activeProject &&
											!matchesAspect(activeProject.settings.canvasSize, platformPreset) && (
												<div className="flex flex-col gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-2">
													<span className="text-xs">
														{`The project is not ${platformPreset.aspect.width}:${platformPreset.aspect.height}; the video keeps the project shape.`}
													</span>
													<Button
														size="sm"
														variant="outline"
														onClick={() =>
															void editor.project.updateSettings({
																settings: {
																	canvasSize: canvasForPreset(platformPreset),
																	canvasSizeMode: "preset",
																},
															})
														}
													>
														{`Switch project to ${platformPreset.aspect.width}:${platformPreset.aspect.height}`}
													</Button>
												</div>
											)}
									</div>
									<QuickSize
										resolution={resolution}
										onResolution={setResolution}
										quality={quality}
										format={format}
										includeAudio={shouldIncludeAudio}
									/>
									<Section
										collapsible
										defaultOpen={false}
										showTopBorder={false}
									>
										<SectionHeader>
											<SectionTitle>Format</SectionTitle>
										</SectionHeader>
										<SectionContent>
											<RadioGroup
												value={format}
												onValueChange={(value) => {
													if (isExportFormat(value)) {
														setFormat(value);
													}
												}}
											>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="mp4" id="mp4" />
													<Label htmlFor="mp4">
														MP4 (H.264) - Better compatibility
													</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="hevc" id="hevc" disabled={hevcSupported === false} />
													<Label htmlFor="hevc" className={hevcSupported === false ? "opacity-50" : undefined}>
														{hevcSupported === false
															? "MP4 (H.265) - Not available on this computer"
															: "MP4 (H.265) - Half the size, same quality"}
													</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="webm" id="webm" />
													<Label htmlFor="webm">
														WebM (VP9) - Smaller file size
													</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="gif" id="gif" />
													<Label htmlFor="gif">GIF - Animated image, no sound</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="mp3" id="mp3" />
													<Label htmlFor="mp3">MP3 - Sound only</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="wav" id="wav" />
													<Label htmlFor="wav">WAV - Sound only, lossless</Label>
												</div>
											</RadioGroup>
										</SectionContent>
									</Section>

									<Section collapsible defaultOpen={false}>
										<SectionHeader>
											<SectionTitle>Quality</SectionTitle>
										</SectionHeader>
										<SectionContent>
											<RadioGroup
												value={quality}
												onValueChange={(value) => {
													if (isExportQuality(value)) {
														setQuality(value);
													}
												}}
											>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="low" id="low" />
													<Label htmlFor="low">Low - Smallest file size</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="medium" id="medium" />
													<Label htmlFor="medium">Medium - Balanced</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="high" id="high" />
													<Label htmlFor="high">High - Recommended</Label>
												</div>
												<div className="flex items-center space-x-2">
													<RadioGroupItem value="very_high" id="very_high" />
													<Label htmlFor="very_high">
														Very high - Largest file size
													</Label>
												</div>
											</RadioGroup>
										</SectionContent>
									</Section>

									<Section collapsible defaultOpen={false}>
										<SectionHeader>
											<SectionTitle>Resolution</SectionTitle>
										</SectionHeader>
										<SectionContent>
											<RadioGroup value={resolution} onValueChange={setResolution}>
												{RESOLUTION_OPTIONS.map((option) => {
													const size =
														option.value === "project"
															? activeProject?.settings.canvasSize
															: exportSizeFor({
																	width: activeProject?.settings.canvasSize.width ?? 1920,
																	height: activeProject?.settings.canvasSize.height ?? 1080,
																	shortSide: Number(option.value),
																});
													return (
														<div key={option.value} className="flex items-center space-x-2">
															<RadioGroupItem value={option.value} id={`res-${option.value}`} />
															<Label htmlFor={`res-${option.value}`}>
																{option.label}
																{size && (
																	<span className="text-muted-foreground ml-1.5 text-xs">
																		{size.width}×{size.height}
																	</span>
																)}
															</Label>
														</div>
													);
												})}
											</RadioGroup>
											<p className="text-muted-foreground mt-2 text-xs">
												Smaller sizes export faster and make smaller files.
											</p>
										</SectionContent>
									</Section>

									<Section collapsible defaultOpen={false}>
										<SectionHeader>
											<SectionTitle>Audio</SectionTitle>
										</SectionHeader>
										<SectionContent>
											<div className="flex items-center space-x-2">
												<Checkbox
													id="include-audio"
													checked={shouldIncludeAudio}
													onCheckedChange={(checked) =>
														setShouldIncludeAudio(!!checked)
													}
												/>
												<Label htmlFor="include-audio">
													Include audio in export
												</Label>
											</div>
										</SectionContent>
									</Section>

									<Section collapsible defaultOpen={false}>
										<SectionHeader>
											<SectionTitle>Review copy</SectionTitle>
										</SectionHeader>
										<SectionContent>
											<div className="flex flex-col gap-2" data-review-copy>
												<p className="text-muted-foreground text-xs">
													A small 720p video with the time and a watermark on it, to send for feedback. Exports in the background.
												</p>
												<Input
													value={reviewWatermark}
													onChange={(e) => setReviewWatermark(e.target.value)}
													placeholder="Watermark (optional)"
												/>
												<div className="flex items-center space-x-2">
													<Checkbox
														id="review-timecode"
														checked={reviewTimecode}
														onCheckedChange={(checked) => setReviewTimecode(!!checked)}
													/>
													<Label htmlFor="review-timecode">Show the time code</Label>
												</div>
												<Button variant="outline" onClick={() => void handleReviewExport()}>
													Export review copy
												</Button>
											</div>
										</SectionContent>
									</Section>

									<ImagesSection onDone={() => onOpenChange(false)} />

									<InterchangeSection onDone={() => onOpenChange(false)} />

									{!AUDIO_ONLY_FORMATS.includes(format) && (
										<Section collapsible defaultOpen={false}>
											<SectionHeader>
												<SectionTitle>Several sizes at once</SectionTitle>
											</SectionHeader>
											<SectionContent>
												<div className="flex flex-col gap-2" data-batch-export>
													<p className="text-muted-foreground text-xs">
														One video per shape, saved together in a folder you pick.
													</p>
													<div className="flex flex-wrap gap-1.5">
														{BATCH_SHAPES.map((shape) => {
															const active = batchShapes.includes(shape.id);
															return (
																<button
																	key={shape.id}
																	type="button"
																	aria-pressed={active}
																	title={shape.hint}
																	onClick={() =>
																		setBatchShapes((list) =>
																			active ? list.filter((id) => id !== shape.id) : [...list, shape.id],
																		)
																	}
																	className={cn(
																		"rounded-md border px-2 py-1 text-xs",
																		active
																			? "border-primary bg-primary/15 text-primary"
																			: "border-border hover:bg-accent",
																	)}
																>
																	<span dir="ltr">{shape.id}</span>
																</button>
															);
														})}
													</div>
													<RadioGroup value={batchFit} onValueChange={(value) => setBatchFit(value as FitMode)}>
														<div className="flex items-center space-x-2">
															<RadioGroupItem value="fill" id="batch-fill" />
															<Label htmlFor="batch-fill">Fill the frame (crops the edges)</Label>
														</div>
														<div className="flex items-center space-x-2">
															<RadioGroupItem value="fit" id="batch-fit" />
															<Label htmlFor="batch-fit">Fit inside (keeps the whole picture)</Label>
														</div>
													</RadioGroup>
													<Button
														variant="outline"
														disabled={batchShapes.length === 0}
														onClick={() => void handleBatchExport()}
													>
														{batchShapes.length === 0
															? "Pick the sizes"
															: `Export ${batchShapes.length} videos`}
													</Button>
												</div>
											</SectionContent>
										</Section>
									)}
								</div>

								<div className="flex flex-col gap-2 p-3 pt-0">
									<Button onClick={handleExport} className="w-full gap-2" disabled={queueRunning}>
										<Download className="size-4" />
										Export
									</Button>
									{/* A computer feature: on a phone it would run with nothing to show how far it is. */}
									<Button variant="outline" onClick={() => void handleBackgroundExport()} className="w-full max-[820px]:hidden">
										Export in background
									</Button>
								</div>
							</>
						)}

						{(isExporting || batch) && (
							<div className="space-y-4 p-3">
								{batch && (
									<p className="text-sm font-medium">
										{`Video ${batch.index + 1} of ${batch.total}`}
										<span className="text-muted-foreground ms-2 text-xs" dir="ltr">
											{batch.label}
										</span>
									</p>
								)}
								<div className="flex flex-col gap-2">
									<div className="flex items-center justify-between text-center">
										<p className="text-muted-foreground text-sm">
											{Math.round(progress * 100)}%
										</p>
										<p className="text-muted-foreground text-sm">100%</p>
									</div>
									<Progress value={progress * 100} className="w-full" />
									<ExportTiming isExporting={isExporting} progress={progress} />
								</div>

								<Button
									variant="outline"
									className="w-full rounded-md"
									onClick={handleCancel}
								>
									Cancel
								</Button>
							</div>
						)}
					</div>
				</>
			)}
		</PopoverContent>
	);
}

function formatDuration(totalSeconds: number): string {
	const seconds = Math.max(0, Math.round(totalSeconds));
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = seconds % 60;
	const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
	const ss = String(s).padStart(2, "0");
	return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * One tap for the video size, and how big the file will be. The estimate
 * uses the same bitrate the exporter aims for, plus the sound.
 */
function QuickSize({
	resolution,
	onResolution,
	quality,
	format,
	includeAudio,
}: {
	resolution: string;
	onResolution: (value: string) => void;
	quality: ExportQuality;
	format: string;
	includeAudio: boolean;
}) {
	const project = useEditor((e) => e.project.getActiveOrNull());
	const totalTicks = useEditor((e) => e.timeline.getTotalDuration() as number);
	if (!project || !["mp4", "webm", "hevc"].includes(format)) return null;
	const canvas = project.settings.canvasSize;
	const seconds = totalTicks / TICKS_PER_SECOND;
	const fps = Number(project.settings.fps) || 30;
	const size =
		resolution === "project" ? canvas : exportSizeFor({ width: canvas.width, height: canvas.height, shortSide: Number(resolution) });
	const videoBits = bitrateFor({ quality, width: size.width, height: size.height, fps }) * (format === "hevc" ? 0.6 : 1);
	const bytes = ((videoBits + (includeAudio ? 128_000 : 0)) * seconds) / 8;
	const mb = bytes / 1_000_000;
	const sizeText = mb < 1 ? "under 1 MB" : mb < 10 ? `about ${mb.toFixed(1)} MB` : `about ${Math.round(mb)} MB`;
	const choices = [
		{ value: "720", label: "720p" },
		{ value: "1080", label: "1080p" },
		{ value: "2160", label: "4K" },
		{ value: "project", label: "Original" },
	];
	return (
		<div className="flex flex-col gap-2 px-4 pt-1 pb-3" data-quick-size>
			<div className="grid grid-cols-4 gap-1.5">
				{choices.map((choice) => (
					<button
						key={choice.value}
						type="button"
						onClick={() => onResolution(choice.value)}
						className={cn(
							"rounded-lg border py-2 text-sm font-medium",
							resolution === choice.value ? "border-primary bg-primary/10 text-primary" : "border-border",
						)}
					>
						{choice.label}
					</button>
				))}
			</div>
			<p className="text-muted-foreground text-xs" dir="auto">
				<span dir="ltr">{`${size.width}×${size.height}`}</span>
				{" · "}
				<span>{seconds > 0 ? sizeText : "The timeline is empty"}</span>
			</p>
		</div>
	);
}

/** Elapsed time and an estimate of what is left. */
function ExportTiming({
	isExporting,
	progress,
}: {
	isExporting: boolean;
	progress: number;
}) {
	const startedAt = useRef<number | null>(null);
	const [now, setNow] = useState(() => performance.now());

	useEffect(() => {
		if (!isExporting) {
			startedAt.current = null;
			return;
		}
		startedAt.current = performance.now();
		const id = setInterval(() => setNow(performance.now()), 1000);
		return () => clearInterval(id);
	}, [isExporting]);

	if (!isExporting || startedAt.current === null) return null;
	const elapsed = (now - startedAt.current) / 1000;
	const remaining =
		progress > 0.02 ? (elapsed / progress) * (1 - progress) : null;

	return (
		<div className="text-muted-foreground flex justify-between text-xs">
			<span>Elapsed {formatDuration(elapsed)}</span>
			<span>
				{remaining === null ? "Estimating…" : `About ${formatDuration(remaining)} left`}
			</span>
		</div>
	);
}

function ExportError({
	error,
	onRetry,
}: {
	error: string;
	onRetry: () => void;
}) {
	const [copied, setCopied] = useState(false);

	const handleCopy = async () => {
		await navigator.clipboard.writeText(error);
		setCopied(true);
		setTimeout(() => setCopied(false), 1000);
	};

	return (
		<div className="space-y-4 p-3">
			<div className="flex flex-col gap-1.5">
				<p className="text-destructive text-sm font-medium">Export failed</p>
				<p className="text-muted-foreground text-xs">{error}</p>
			</div>

			<div className="flex gap-2">
				<Button
					variant="outline"
					size="sm"
					className="h-8 flex-1 text-xs"
					onClick={handleCopy}
				>
					{copied ? <Check className="text-constructive" /> : <Copy />}
					Copy
				</Button>
				<Button
					variant="outline"
					size="sm"
					className="h-8 flex-1 text-xs"
					onClick={onRetry}
				>
					<RotateCcw />
					Retry
				</Button>
			</div>
		</div>
	);
}
