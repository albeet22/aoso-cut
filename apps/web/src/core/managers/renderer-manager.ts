import { SEE_THROUGH_BACKGROUND, SeeThroughRenderer } from "@/services/renderer/see-through";
import { beginCompositorExport } from "@/services/renderer/canvas-renderer";
import type { EditorCore } from "@/core";
import type { RootNode } from "@/services/renderer/nodes/root-node";
import type { TBackground, TCanvasSize } from "@/project/types";
import type { ExportOptions, ExportResult } from "@/export";
import { adaptTracks } from "@/export/adapt";
import { addReviewOverlays } from "@/export/review";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import { takeUnreadable } from "@/services/renderer/problems";
import { SceneExporter, exportSizeFor, gifSizeFor } from "@/services/renderer/scene-exporter";
import { AUDIO_ONLY_FORMATS } from "@/export";
import { buildScene } from "@/services/renderer/scene-builder";
import { createTimelineAudioBuffer } from "@/media/audio";
import { hasSoundReactiveGraphics, refreshSoundAnalysis } from "@/audio-visual/analyze";
import { formatTimecode } from "opencut-wasm";
import { useExportScreen } from "@/export/export-screen-store";
import { frameRateToFloat } from "@/fps/utils";
import { downloadBlob } from "@/utils/browser";

type SnapshotResult =
	| { success: true; blob: Blob; filename: string }
	| { success: false; error: string };

export class RendererManager {
	private renderTree: RootNode | null = null;
	private renderSize: TCanvasSize | null = null;
	private _isDegraded = false;
	private listeners = new Set<() => void>();

	constructor(private editor: EditorCore) {}

	get isDegraded(): boolean {
		return this._isDegraded;
	}

	setDegraded(degraded: boolean): void {
		if (this._isDegraded === degraded) return;
		this._isDegraded = degraded;
		this.notify();
	}

	/** The preview's scene, and the size it is laid out for (a phone draws it smaller than the project). */
	setRenderTree({ renderTree, size }: { renderTree: RootNode | null; size: TCanvasSize }): void {
		this.renderTree = renderTree;
		if (this.renderSize?.width !== size.width || this.renderSize.height !== size.height) this.renderSize = size;
		this.notify();
	}

	getRenderSize(): TCanvasSize | null {
		return this.renderSize;
	}

	/** The project the way it is exported: original files, at its own size. */
	private buildFullScene(background?: TBackground): RootNode {
		const { settings } = this.editor.project.getActive();
		return buildScene({
			tracks: this.editor.timeline.getPreviewTracks() ?? this.editor.scenes.getActiveScene().tracks,
			mediaAssets: this.editor.media.getAssets(),
			duration: this.editor.timeline.getTotalDuration(),
			canvasSize: settings.canvasSize,
			background: background ?? settings.background,
		});
	}

	getRenderTree(): RootNode | null {
		return this.renderTree;
	}

	async saveSnapshot(): Promise<{ success: boolean; error?: string }> {
		const snapshot = await this.createSnapshot();
		if (!snapshot.success) {
			return snapshot;
		}

		downloadBlob({ blob: snapshot.blob, filename: snapshot.filename });
		return { success: true };
	}

	async copySnapshot(): Promise<{ success: boolean; error?: string }> {
		if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
			return {
				success: false,
				error: "Clipboard image copy is not supported in this browser",
			};
		}

		const snapshot = await this.createSnapshot();
		if (!snapshot.success) {
			return snapshot;
		}

		try {
			await navigator.clipboard.write([
				new ClipboardItem({
					[snapshot.blob.type || "image/png"]: snapshot.blob,
				}),
			]);
			return { success: true };
		} catch (error) {
			console.error("Copy snapshot failed:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : "Unknown error",
			};
		}
	}

	/**
	 * Draws the project at `time` (default: the playhead) into a new canvas.
	 * `quick` takes the preview's own scene: smaller, and there already.
	 */
	async renderFrame({
		time,
		seeThrough = false,
		quick = false,
	}: { time?: number; seeThrough?: boolean; quick?: boolean } = {}): Promise<HTMLCanvasElement | null> {
		const activeProject = this.editor.project.getActive();
		if (!activeProject || this.editor.timeline.getTotalDuration() === 0) return null;
		const { fps } = activeProject.settings;
		const ready = quick ? this.renderTree : null;
		const canvasSize = (ready && this.renderSize) || activeProject.settings.canvasSize;
		const renderTime = Math.max(
			0,
			Math.min(time ?? this.editor.playback.getCurrentTime(), this.editor.timeline.getLastFrameTime()),
		);
		const renderer = new CanvasRenderer({ width: canvasSize.width, height: canvasSize.height, fps });
		const canvas = document.createElement("canvas");
		canvas.width = canvasSize.width;
		canvas.height = canvasSize.height;
		if (seeThrough) await this.drawSeeThrough(renderer, canvas)(renderTime);
		else await renderer.renderToCanvas({ node: ready ?? this.buildFullScene(), time: renderTime, targetCanvas: canvas });
		return canvas;
	}

	/** Draws frames of the project without its background into this canvas. */
	private drawSeeThrough(renderer: CanvasRenderer, canvas: HTMLCanvasElement): (time: number) => Promise<void> {
		const { canvasSize } = this.editor.project.getActive().settings;
		const node = this.buildFullScene(SEE_THROUGH_BACKGROUND);
		const target = canvas.getContext("2d");
		if (!target) throw new Error("Could not create the picture");
		const seeThrough = new SeeThroughRenderer(renderer, node, canvasSize);
		return (time) => seeThrough.render({ time, target });
	}

	/**
	 * Draws the project at each time (ticks) into one reused canvas and hands
	 * it to `onFrame` before the next one. Stops early when `isCancelled`.
	 */
	async renderFrames({
		times,
		onFrame,
		isCancelled,
		seeThrough = false,
	}: {
		times: number[];
		seeThrough?: boolean;
		onFrame: (canvas: HTMLCanvasElement, index: number) => Promise<void>;
		isCancelled?: () => boolean;
	}): Promise<number> {
		const activeProject = this.editor.project.getActive();
		if (!activeProject) return 0;
		const scene = this.buildFullScene();
		const { canvasSize, fps } = activeProject.settings;
		const renderer = new CanvasRenderer({ width: canvasSize.width, height: canvasSize.height, fps });
		const canvas = document.createElement("canvas");
		canvas.width = canvasSize.width;
		canvas.height = canvasSize.height;
		const last = this.editor.timeline.getLastFrameTime();
		let done = 0;
		const drawPlain = (time: number) => renderer.renderToCanvas({ node: scene, time, targetCanvas: canvas });
		const draw = seeThrough ? this.drawSeeThrough(renderer, canvas) : drawPlain;
		const finished = beginCompositorExport();
		try {
			for (const [index, time] of times.entries()) {
				if (isCancelled?.()) break;
				await draw(Math.max(0, Math.min(time, last)));
				await onFrame(canvas, index);
				done++;
			}
		} finally {
			finished();
		}
		return done;
	}

	private async createSnapshot(): Promise<SnapshotResult> {
		try {
			const activeProject = this.editor.project.getActive();

			if (!activeProject) {
				return { success: false, error: "No project or scene to capture" };
			}

			const duration = this.editor.timeline.getTotalDuration();
			if (duration === 0) {
				return { success: false, error: "Project is empty" };
			}

			const { canvasSize, fps } = activeProject.settings;
			const renderTime = Math.min(
				this.editor.playback.getCurrentTime(),
				this.editor.timeline.getLastFrameTime(),
			);

			const renderer = new CanvasRenderer({
				width: canvasSize.width,
				height: canvasSize.height,
				fps,
			});

			const tempCanvas = document.createElement("canvas");
			tempCanvas.width = canvasSize.width;
			tempCanvas.height = canvasSize.height;

			await renderer.renderToCanvas({
				node: this.buildFullScene(),
				time: renderTime,
				targetCanvas: tempCanvas,
			});

			const blob = await new Promise<Blob | null>((resolve) => {
				tempCanvas.toBlob((result) => resolve(result), "image/png");
			});

			if (!blob) {
				return { success: false, error: "Failed to create image" };
			}

			const timecode = formatTimecode({ time: renderTime, rate: fps })!.replace(/:/g, "-");
			const safeName =
				activeProject.metadata.name.replace(/[<>:"/\\|?*]/g, "-").trim() ||
				"snapshot";
			const filename = `${safeName}-${timecode}.png`;

			return { success: true, blob, filename };
		} catch (error) {
			console.error("Snapshot capture failed:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : "Unknown error",
			};
		}
	}

	async exportProject({
		options,
		onProgress,
		onCancel,
	}: {
		options: ExportOptions;
		onProgress?: ({ progress }: { progress: number }) => void;
		onCancel?: () => boolean;
	}): Promise<ExportResult> {
		const { format, quality, fps, includeAudio, writable, resolution } = options;

		try {
			const sceneTracks = options.tracks ?? this.editor.scenes.getActiveScene().tracks;
			const mediaAssets = this.editor.media.getAssets();
			const activeProject = this.editor.project.getActive();

			if (!activeProject) {
				return { success: false, error: "No active project" };
			}

			// A queued export keeps the length of the timeline it copied.
			const duration = options.tracks
				? [options.tracks.main, ...options.tracks.overlay, ...options.tracks.audio]
						.flatMap((t) => t.elements as Array<{ startTime: number; duration: number }>)
						.reduce((end, e) => Math.max(end, e.startTime + e.duration), 0)
				: this.editor.timeline.getTotalDuration();
			if (duration === 0) {
				return { success: false, error: "Project is empty" };
			}

			const exportFps = fps ?? activeProject.settings.fps;
			const shape = options.canvasSize ?? activeProject.settings.canvasSize;
			const reshaped = options.canvasSize
				? adaptTracks({
						tracks: sceneTracks,
						mediaAssets,
						from: activeProject.settings.canvasSize,
						to: options.canvasSize,
						mode: options.fit ?? "fill",
					})
				: sceneTracks;
			// Everything is drawn at the size of the video itself: a smaller one is
			// made faster, a larger one is sharp instead of blown up.
			const canvasSize = format === "gif" ? gifSizeFor(shape) : exportSizeFor({ ...shape, shortSide: resolution });
			const adapted = adaptTracks({ tracks: reshaped, mediaAssets, from: shape, to: canvasSize, mode: "fit" });
			const tracks = options.review
				? addReviewOverlays(adapted, {
						review: options.review,
						duration,
						canvas: canvasSize,
						fps: frameRateToFloat(activeProject.settings.fps),
					})
				: adapted;

			let audioBuffer: AudioBuffer | null = null;
			const audioOnly = AUDIO_ONLY_FORMATS.includes(format);
			const mixesSound = (includeAudio && format !== "gif") || audioOnly;
			const soundShare = audioOnly ? 0.7 : 0.05;
			if (hasSoundReactiveGraphics(tracks)) {
				await refreshSoundAnalysis({ tracks, mediaAssets, duration });
			}
			if (mixesSound) {
				onProgress?.({ progress: 0 });
				// Mixing the sound counts for its share of the bar, and Cancel works in it.
				const mixing = new AbortController();
				const watch = setInterval(() => {
					if (onCancel?.()) mixing.abort();
				}, 100);
				try {
					audioBuffer = await createTimelineAudioBuffer({
						tracks,
						mediaAssets,
						duration,
						onProgress: (progress) => onProgress?.({ progress: progress * soundShare }),
						signal: mixing.signal,
					});
				} finally {
					clearInterval(watch);
				}
				if (mixing.signal.aborted) return { success: false, cancelled: true };
			}

			const scene = buildScene({
				tracks,
				mediaAssets,
				duration,
				canvasSize,
				background: options.seeThrough
					? SEE_THROUGH_BACKGROUND
					: (options.background ?? activeProject.settings.background),
			});

			takeUnreadable();
			const exporter = new SceneExporter({
				width: canvasSize.width,
				height: canvasSize.height,
				fps: exportFps,
				format,
				quality,
				shouldIncludeAudio: (!!includeAudio && format !== "gif") || audioOnly,
				audioBuffer: audioBuffer || undefined,
				writable,
				seeThrough: options.seeThrough,
			});

			exporter.on("progress", (progress) => {
				const adjustedProgress = mixesSound
					? soundShare + progress * (1 - soundShare)
					: progress;
				onProgress?.({ progress: adjustedProgress });
			});

			exporter.on("waiting", (waiting) => useExportScreen.getState().setWaiting(waiting));

			let cancelled = false;
			const checkCancel = () => {
				if (onCancel?.()) {
					cancelled = true;
					exporter.cancel();
				}
			};

			const cancelInterval = setInterval(checkCancel, 100);

			try {
				const buffer = await exporter.export({ rootNode: scene });
				clearInterval(cancelInterval);

				if (cancelled) {
					return { success: false, cancelled: true };
				}

				if (!buffer) {
					return { success: false, error: "Export failed to produce buffer" };
				}

				const unreadable = takeUnreadable();
				if (writable) {
					return { success: true, savedToFile: true, unreadable };
				}

				return {
					success: true,
					buffer,
					unreadable,
				};
			} finally {
				clearInterval(cancelInterval);
			}
		} catch (error) {
			console.error("Export failed:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : "Unknown export error",
			};
		}
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private notify(): void {
		this.listeners.forEach((fn) => {
			fn();
		});
	}
}
