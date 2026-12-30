"use client";

import { previewFrameGap, startBatterySaver, useBatterySaver } from "@/power/battery-saver";
import { adaptTracks } from "@/export/adapt";
import { previewSizeFor } from "@/preview/render-size";
import { useIsPhone } from "@/utils/phone";
import { reportSlowPreview } from "@/media/proxy";
import { useExportScreen } from "@/export/export-screen-store";
import { isCompositorExporting } from "@/services/renderer/canvas-renderer";
import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { hasSoundReactiveGraphics, refreshSoundAnalysis } from "@/audio-visual/analyze";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import useDeepCompareEffect from "use-deep-compare-effect";
import { useEditor } from "@/editor/use-editor";
import { useRafLoop } from "@/hooks/use-raf-loop";
import { useContainerSize } from "@/hooks/use-container-size";
import { useFullscreen } from "@/hooks/use-fullscreen";
import { useFontsVersion, watchFonts } from "@/fonts/fonts-version";
import { getElementFontFamilies } from "@/timeline/element-utils";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import { wasmCompositor } from "@/services/renderer/compositor/wasm-compositor";
import { TICKS_PER_SECOND } from "@/wasm";
import type { RootNode } from "@/services/renderer/nodes/root-node";
import { buildScene } from "@/services/renderer/scene-builder";
import { setMotionPreviewPaused } from "@/motion/runtime";
import {
	getProxyActivity,
	getProxyVersion,
	warmUpProxies,
	subscribeToProxies,
} from "@/media/proxy";
import { PreviewOverlayLayer } from "./overlay-layer";
import { PreviewInteractionOverlay } from "./preview-interaction-overlay";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import type {
	PreviewOverlayControl,
	PreviewOverlayInstance,
} from "@/preview/overlays";
import { PreviewContextMenu } from "./context-menu";
import { PreviewToolbar } from "./toolbar";
import {
	PreviewViewportProvider,
	usePreviewViewportState,
} from "./preview-viewport";
import { WatchControls } from "./watch-controls";
import { cn } from "@/utils/ui";

/** With window.__renderPerf on, keeps preview frame counts and times in window.__previewStats. */
function notePreviewFrame(ms: number) {
	if (typeof window === "undefined" || !(window as { __renderPerf?: boolean }).__renderPerf) return;
	const w = window as unknown as { __previewStats?: { frames: number; totalMs: number; maxMs: number } };
	const stats = (w.__previewStats ??= { frames: 0, totalMs: 0, maxMs: 0 });
	stats.frames++;
	stats.totalMs += ms;
	stats.maxMs = Math.max(stats.maxMs, ms);
}

/**
 * Watches how long preview frames take while playing. When the preview keeps
 * falling well behind (under half the frame rate for a few seconds), lighter
 * copies are made of the videos under the playhead (see media/proxy.ts).
 */
const speedWatch = { since: 0, frames: 0, warned: false };
function watchPlaybackSpeed(editor: EditorCore, _ms: number, fps: number) {
	const now = performance.now();
	if (!speedWatch.since || now - speedWatch.since > 6000) {
		// A new stretch of playback.
		speedWatch.since = now;
		speedWatch.frames = 0;
	}
	speedWatch.frames++;
	const elapsed = now - speedWatch.since;
	if (elapsed < 3000) return;
	const slow = speedWatch.frames < (fps * elapsed * 0.5) / 1000;
	speedWatch.since = now;
	speedWatch.frames = 0;
	if (!slow) return;
	const playhead = editor.playback.getCurrentTime();
	const tracks = editor.scenes.getActiveScene().tracks;
	const ids = [tracks.main, ...tracks.overlay]
		.flatMap((t) => t.elements as Array<{ type: string; mediaId?: string; startTime: number; duration: number }>)
		.filter((e) => e.type === "video" && e.mediaId && playhead >= e.startTime && playhead < e.startTime + e.duration)
		.map((e) => e.mediaId as string);
	if (reportSlowPreview(ids) > 0 && !speedWatch.warned) {
		speedWatch.warned = true;
		toast.info("Making the preview smoother", {
			description: "Light copies of these videos are being prepared for editing. Export still uses the originals.",
		});
	}
}

function usePreviewSize() {
	const canvasSize = useEditor(
		(e) => e.project.getActive()?.settings.canvasSize,
	);

	return {
		width: canvasSize?.width,
		height: canvasSize?.height,
	};
}

function normalizeWheelDelta({
	delta,
	deltaMode,
	pageSize,
}: {
	delta: number;
	deltaMode: number;
	pageSize: number;
}): number {
	if (deltaMode === WheelEvent.DOM_DELTA_LINE) {
		return delta * 16;
	}

	if (deltaMode === WheelEvent.DOM_DELTA_PAGE) {
		return delta * pageSize;
	}

	return delta;
}

export function PreviewPanel({
	overlayControls,
	overlayInstances,
	onOverlayVisibilityChange,
}: {
	overlayControls: PreviewOverlayControl[];
	overlayInstances: PreviewOverlayInstance[];
	onOverlayVisibilityChange: (params: {
		overlayId: string;
		isVisible: boolean;
	}) => void;
}) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [container, setContainer] = useState<HTMLDivElement | null>(null);
	const wide = useEditor((e) => {
		const { width, height } = e.project.getActive().settings.canvasSize;
		return width > height;
	});
	const { fills, toggleFullscreen } = useFullscreen({ containerRef, wide });
	const handleContainerRef = useCallback((node: HTMLDivElement | null) => {
		containerRef.current = node;
		setContainer(node);
	}, []);

	return (
		<div
			ref={handleContainerRef}
			className={cn(
				"flex min-h-0 min-w-0 flex-col",
				fills ? "fixed inset-0 z-[90] bg-black" : "bg-background relative size-full",
			)}
			data-watching={fills || undefined}
		>
			<PreviewCanvas
				container={container}
				watching={fills}
				onToggleFullscreen={toggleFullscreen}
				overlayControls={overlayControls}
				overlayInstances={overlayInstances}
				onOverlayVisibilityChange={onOverlayVisibilityChange}
			/>
			<RenderTreeController />
			<ProxyStatusBadge />
		</div>
	);
}

function useProxyVersion(): number {
	return useSyncExternalStore(subscribeToProxies, getProxyVersion, () => 0);
}

/** Small note while heavy videos are being optimised for smooth preview. */
function ProxyStatusBadge() {
	useProxyVersion();
	const { building, progress } = getProxyActivity();
	if (building === 0) return null;
	return (
		<div dir="auto" className="pointer-events-none absolute top-2 left-2 z-20 rounded-md bg-black/70 px-2 py-1 text-[11px] text-white">
			{building > 1
				? `Preparing ${building} videos for a smooth preview… ${Math.round(progress * 100)}%`
				: `Preparing the video for a smooth preview… ${Math.round(progress * 100)}%`}
		</div>
	);
}

function RenderTreeController() {
	const editor = useEditor();
	const tracks = useEditor(
		(e) => e.timeline.getPreviewTracks() ?? e.scenes.getActiveScene().tracks,
	);
	const mediaAssets = useEditor((e) => e.media.getAssets());
	const activeProject = useEditor((e) => e.project.getActive());

	const { width, height } = usePreviewSize();
	const phone = useIsPhone();
	const saver = useBatterySaver((state) => state.active);
	// Rebuild when a preview proxy becomes ready so playback switches to it.
	const proxyVersion = useProxyVersion();
	// Texts are laid out again when a font they use arrives, or goes.
	const fontsVersion = useFontsVersion((state) => state.version);
	useEffect(
		() =>
			watchFonts(() => {
				const scene = editor.scenes.getActiveSceneOrNull();
				return scene ? getElementFontFamilies({ tracks: scene.tracks }) : [];
			}),
		[editor],
	);

	// Optimise heavy videos as soon as they are imported, before they are edited.
	useEffect(() => {
		warmUpProxies(mediaAssets);
	}, [mediaAssets, proxyVersion]);

	// Sound-reactive graphics: analyse the mix (debounced), then redraw.
	const [soundVersion, setSoundVersion] = useState(0);
	useDeepCompareEffect(() => {
		if (!hasSoundReactiveGraphics(tracks)) return;
		const timer = setTimeout(() => {
			void refreshSoundAnalysis({ tracks, mediaAssets, duration: editor.timeline.getTotalDuration() })
				.then((changed) => changed && setSoundVersion((v) => v + 1))
				.catch((error) => console.warn("[audio-visual] analysis failed:", error));
		}, 800);
		return () => clearTimeout(timer);
	}, [tracks, mediaAssets]);

	useDeepCompareEffect(() => {
		if (!activeProject) return;

		const canvas = { width, height };
		const size = previewSizeFor({ canvas, phone, saver });
		const renderTree = buildScene({
			tracks: adaptTracks({ tracks, mediaAssets, from: canvas, to: size, mode: "fit" }),
			mediaAssets,
			duration: editor.timeline.getTotalDuration(),
			canvasSize: size,
			background: activeProject.settings.background,
			isPreview: true,
		});

		editor.renderer.setRenderTree({ renderTree, size });
	}, [tracks, mediaAssets, activeProject?.settings.background, width, height, phone, saver, proxyVersion, soundVersion, fontsVersion]);

	return null;
}

function PreviewCanvas({
	container,
	watching,
	onToggleFullscreen,
	overlayControls,
	overlayInstances,
	onOverlayVisibilityChange,
}: {
	container: HTMLElement | null;
	/** Filling a phone's screen: only the video and a player's controls. */
	watching: boolean;
	onToggleFullscreen: () => void;
	overlayControls: PreviewOverlayControl[];
	overlayInstances: PreviewOverlayInstance[];
	onOverlayVisibilityChange: (params: {
		overlayId: string;
		isVisible: boolean;
	}) => void;
}) {
	const canvasMountRef = useRef<HTMLDivElement>(null);
	const viewportRef = useRef<HTMLDivElement>(null);
	const lastFrameRef = useRef(-1);
	const lastSceneRef = useRef<RootNode | null>(null);
	const renderingRef = useRef(false);
	const lastRedrawRef = useRef(0);
	const { width: nativeWidth, height: nativeHeight } = usePreviewSize();
	const viewportSize = useContainerSize({ containerRef: viewportRef });
	const editor = useEditor();
	const activeProject = useEditor((e) => e.project.getActive());
	const renderTree = useEditor((e) => e.renderer.getRenderTree());
	const drawnSize = useEditor((e) => e.renderer.getRenderSize());

	// Entrance animations show their clip whole on its first frame only while paused.
	useEffect(() => {
		const sync = () =>
			setMotionPreviewPaused(!editor.playback.getIsPlaying());
		sync();
		return editor.playback.subscribe(sync);
	}, [editor]);
	const viewport = usePreviewViewportState({
		canvasHeight: nativeHeight,
		canvasWidth: nativeWidth,
		viewportHeight: viewportSize.height,
		viewportRef,
		viewportWidth: viewportSize.width,
	});
	const { canPan, panByScreenDelta, scaleZoom } = viewport;

	const drawnWidth = drawnSize?.width ?? nativeWidth;
	const drawnHeight = drawnSize?.height ?? nativeHeight;
	const renderer = useMemo(
		() => new CanvasRenderer({ width: drawnWidth, height: drawnHeight, fps: activeProject.settings.fps }),
		[drawnWidth, drawnHeight, activeProject.settings.fps],
	);

	// Mount the compositor's output canvas directly into the preview. wgpu
	// renders straight into this element, so there is no intermediate copy —
	// the container div owns positioning/styling, the canvas itself fills it.
	const [chip, setChip] = useState(0);
	useEffect(() => wasmCompositor.onNewCanvas(() => setChip((n) => n + 1)), []);
	useEffect(() => {
		const mount = canvasMountRef.current;
		if (!mount || wasmCompositor.isLost()) return;
		const outputCanvas = renderer.getOutputCanvas();
		outputCanvas.style.display = "block";
		outputCanvas.style.width = "100%";
		outputCanvas.style.height = "100%";
		mount.appendChild(outputCanvas);
		return () => {
			if (outputCanvas.parentElement === mount) {
				mount.removeChild(outputCanvas);
			}
		};
	}, [renderer, chip]);

	const render = useCallback(() => {
		if (!renderTree || renderingRef.current || wasmCompositor.isLost()) return;
		// Behind the phone's export page nobody sees it, and the export needs all there is.
		if (isCompositorExporting() && useExportScreen.getState().watching) return;

		const renderTime = Math.min(
			editor.playback.getCurrentTime(),
			editor.timeline.getLastFrameTime(),
		);
		const ticksPerFrame = Math.round(
			(TICKS_PER_SECOND * renderer.fps.denominator) / renderer.fps.numerator,
		);
		const frame = Math.floor(renderTime / ticksPerFrame);

		const unchanged = frame === lastFrameRef.current && renderTree === lastSceneRef.current;
		if (unchanged) {
			// Something else (project thumbnail, scopes, an export) may have
			// drawn through the shared compositor: draw our frame again, but
			// only once a second while an export is running.
			if (renderer.ownsCompositorFrame()) return;
			if (isCompositorExporting() && performance.now() - lastRedrawRef.current < 1000) return;
		}
		// Battery saver: fewer pictures a second while playing.
		const gap = previewFrameGap();
		if (gap > 0 && !unchanged && editor.playback.getIsPlaying() && performance.now() - lastRedrawRef.current < gap) return;
		lastRedrawRef.current = performance.now();

		renderingRef.current = true;
		lastSceneRef.current = renderTree;
		lastFrameRef.current = frame;
		const started = performance.now();
		renderer
			.render({ node: renderTree, time: renderTime })
			.then(() => {
				const ms = performance.now() - started;
				notePreviewFrame(ms);
				if (editor.playback.getIsPlaying()) watchPlaybackSpeed(editor, ms, renderer.fps.numerator / renderer.fps.denominator);
			})
			// One picture that fails doesn't end the preview.
			.catch((error: unknown) => console.warn("The preview couldn't draw a picture:", error))
			.finally(() => {
				renderingRef.current = false;
			});
	}, [renderer, renderTree, editor.playback, editor.timeline]);

	useRafLoop(render);
	useEffect(() => startBatterySaver(), []);

	useEffect(() => {
		const container = viewportRef.current;
		if (!container) return;

		let pendingZoomDelta = 0;
		let pendingPanDeltaX = 0;
		let pendingPanDeltaY = 0;
		let zoomRafId: ReturnType<typeof requestAnimationFrame> | null = null;
		let panRafId: ReturnType<typeof requestAnimationFrame> | null = null;

		const onWheel = (event: WheelEvent) => {
			const normalizedDeltaX = normalizeWheelDelta({
				delta: event.deltaX,
				deltaMode: event.deltaMode,
				pageSize: container.clientWidth,
			});
			const normalizedDeltaY = normalizeWheelDelta({
				delta: event.deltaY,
				deltaMode: event.deltaMode,
				pageSize: container.clientHeight,
			});
			const isZoomGesture = event.ctrlKey || event.metaKey;
			if (isZoomGesture) {
				event.preventDefault();
				pendingZoomDelta += normalizedDeltaY;

				if (zoomRafId === null) {
					zoomRafId = requestAnimationFrame(() => {
						const cappedDelta =
							Math.sign(pendingZoomDelta) *
							Math.min(Math.abs(pendingZoomDelta), 30);
						const zoomFactor = Math.exp(-cappedDelta / 300);

						scaleZoom({ factor: zoomFactor });
						pendingZoomDelta = 0;
						zoomRafId = null;
					});
				}

				return;
			}

			if (!canPan) {
				return;
			}

			if (normalizedDeltaX === 0 && normalizedDeltaY === 0) {
				return;
			}

			event.preventDefault();
			pendingPanDeltaX += normalizedDeltaX;
			pendingPanDeltaY += normalizedDeltaY;

			if (panRafId === null) {
				panRafId = requestAnimationFrame(() => {
					panByScreenDelta({
						deltaX: pendingPanDeltaX,
						deltaY: pendingPanDeltaY,
					});
					pendingPanDeltaX = 0;
					pendingPanDeltaY = 0;
					panRafId = null;
				});
			}
		};

		container.addEventListener("wheel", onWheel, {
			capture: true,
			passive: false,
		});

		return () => {
			container.removeEventListener("wheel", onWheel, {
				capture: true,
			});
			if (zoomRafId !== null) {
				cancelAnimationFrame(zoomRafId);
			}
			if (panRafId !== null) {
				cancelAnimationFrame(panRafId);
			}
		};
	}, [canPan, panByScreenDelta, scaleZoom]);

	return (
		<PreviewViewportProvider value={viewport}>
			<div className="flex size-full min-h-0 min-w-0 flex-col">
				<div className={cn("flex min-h-0 min-w-0 flex-1", watching ? "bg-black" : "bg-well p-4 phone:p-0")}>
					<ContextMenu>
						<ContextMenuTrigger asChild>
							<div
								ref={viewportRef}
								className="relative flex size-full min-h-0 min-w-0 items-center justify-center overflow-hidden"
							>
							<div
								ref={canvasMountRef}
								data-preview-canvas
								className="absolute block"
								style={{
									left: viewport.sceneLeft,
									top: viewport.sceneTop,
									width: viewport.sceneWidth,
									height: viewport.sceneHeight,
									background:
										activeProject.settings.background.type === "color"
											? activeProject.settings.background.color
											: "transparent",
								}}
							/>
								<PreviewOverlayLayer
									instances={overlayInstances}
									plane="under-interaction"
								/>
								{!watching && <PreviewInteractionOverlay />}
								<PreviewOverlayLayer
									instances={overlayInstances}
									plane="over-interaction"
								/>
							</div>
						</ContextMenuTrigger>
						<PreviewContextMenu
							onToggleFullscreen={onToggleFullscreen}
							container={container}
							overlayControls={overlayControls}
							onOverlayVisibilityChange={onOverlayVisibilityChange}
						/>
					</ContextMenu>
				</div>
				{watching ? <WatchControls onClose={onToggleFullscreen} /> : <PreviewToolbar onToggleFullscreen={onToggleFullscreen} />}
			</div>
		</PreviewViewportProvider>
	);
}
