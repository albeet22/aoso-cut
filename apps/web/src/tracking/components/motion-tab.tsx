// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import type { MediaAsset } from "@/media/types";
import type { TimelineElement, VideoElement } from "@/timeline";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { cn } from "@/utils/ui";
import { getSourceTimeAtClipTime } from "@/retime";
import { TICKS_PER_SECOND } from "@/wasm";
import { AnalysisCancelled, analyzeStabilization, analyzeTracking } from "@/tracking/analyze";
import { followAnimations, trackedPointsOnCanvas } from "@/tracking/follow";
import { analyzeReframe, reframeElement } from "@/tracking/reframe-action";
import { croppedSize, outsideCrop } from "@/crop/crop";
import type { StabilizeStrength } from "@/tracking/types";
import { isPrivacyFx, type PrivacyType } from "@/tracking/privacy";
import type { ClipFx } from "@/fx/definitions";
import { generateUUID } from "@/utils/id";

const STRENGTHS: Array<{ id: StabilizeStrength; label: string }> = [
	{ id: "light", label: "Mild" },
	{ id: "medium", label: "Medium" },
	{ id: "strong", label: "Strong" },
];

function num(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function assetOf(editor: EditorCore, element: VideoElement): MediaAsset | null {
	return editor.media.getAssets().find((a) => a.id === element.mediaId) ?? null;
}

/** Source second under the playhead (or the clip's first frame). */
function sourceSecondsAtPlayhead(editor: EditorCore, element: VideoElement): number {
	const now = editor.playback.getCurrentTime();
	const clipTime = Math.min(Math.max(0, now - element.startTime), Math.max(0, element.duration - 1));
	return (element.trimStart + getSourceTimeAtClipTime({ clipTime, retime: element.retime })) / TICKS_PER_SECOND;
}

/** Runs a long analysis with a progress toast that has a Cancel button. */
export async function withProgress<T>(label: string, run: (p: (v: number) => void, cancelled: () => boolean) => Promise<T>) {
	let cancelled = false;
	const id = toast.loading(`${label} 0%`, {
		action: { label: "Cancel", onClick: () => (cancelled = true) },
		duration: Number.POSITIVE_INFINITY,
	});
	let last = 0;
	try {
		const result = await run(
			(v) => {
				const now = performance.now();
				if (now - last < 250) return;
				last = now;
				toast.loading(`${label} ${Math.round(v * 100)}%`, {
					id,
					action: { label: "Cancel", onClick: () => (cancelled = true) },
					duration: Number.POSITIVE_INFINITY,
				});
			},
			() => cancelled,
		);
		toast.dismiss(id);
		return result;
	} catch (error) {
		toast.dismiss(id);
		if (error instanceof AnalysisCancelled) return null;
		throw error;
	}
}

/** Stabilisation and object tracking for a video clip. */
export function VideoMotionTab({ element, trackId }: { element: VideoElement; trackId: string }) {
	const editor = useEditor();
	const [strength, setStrength] = useState<StabilizeStrength>(element.stabilize?.strength ?? "medium");
	const [box, setBox] = useState(element.tracking?.box ?? 0.12);
	const [busy, setBusy] = useState(false);
	const [picking, setPicking] = useState<"track" | "privacy" | false>(false);
	const [privacy, setPrivacy] = useState<{ type: PrivacyType; oval: boolean; size: number; amount: number }>({
		type: "privacy-blur",
		oval: true,
		size: 0.18,
		amount: 0.7,
	});

	const patch = (changes: Partial<VideoElement>) =>
		editor.timeline.updateElements({ updates: [{ trackId, elementId: element.id, patch: changes }] });

	const stabilize = async () => {
		const asset = assetOf(editor, element);
		if (!asset) return;
		setBusy(true);
		try {
			const data = await withProgress("Analysing camera shake…", (onProgress, isCancelled) =>
				analyzeStabilization({ element, asset, strength, onProgress, isCancelled }),
			);
			if (data) {
				patch({ stabilize: data });
				toast.success("Video stabilized", { description: `Zoomed in ${Math.round((data.zoom - 1) * 100)}% to hide the edges.` });
			}
		} catch (error) {
			toast.error("Couldn't stabilize", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	const track = async (point: { x: number; y: number }) => {
		const asset = assetOf(editor, element);
		if (!asset) return;
		setBusy(true);
		try {
			const data = await withProgress("Tracking…", (onProgress, isCancelled) =>
				analyzeTracking({
					element,
					asset,
					startSeconds: sourceSecondsAtPlayhead(editor, element),
					x: point.x,
					y: point.y,
					box,
					onProgress,
					isCancelled,
				}),
			);
			if (data) {
				patch({ tracking: data });
				toast.success("Object tracked", {
					description: "Now select a text or sticker and press “Follow” in its Transform tab.",
				});
			}
		} catch (error) {
			toast.error("Couldn't track", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	const reframe = async (shape: { width: number; height: number }) => {
		const asset = assetOf(editor, element);
		if (!asset) return;
		const project = editor.project.getActive();
		const short = 1080;
		const canvas =
			shape.width >= shape.height
				? { width: Math.round((short * shape.width) / shape.height / 2) * 2, height: short }
				: { width: short, height: Math.round((short * shape.height) / shape.width / 2) * 2 };
		setBusy(true);
		try {
			const result = await withProgress("Finding the action…", (onProgress, isCancelled) =>
				analyzeReframe({ element, asset, canvas, onProgress, isCancelled }),
			);
			if (!result) return;
			if (
				project.settings.canvasSize.width !== canvas.width ||
				project.settings.canvasSize.height !== canvas.height
			) {
				await editor.project.updateSettings({ settings: { canvasSize: canvas, canvasSizeMode: "preset" } });
			}
			const { params, animations } = reframeElement({
				element,
				asset,
				canvas,
				times: result.times,
				centers: result.centers,
			});
			// It chooses its own part of the whole picture.
			patch({ params, animations, crop: undefined } as Partial<VideoElement>);
			toast.success("Reframed", { description: "The frame follows the action. Drag the keyframes to adjust." });
		} catch (error) {
			toast.error("Couldn't reframe", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	const stab = element.stabilize;
	const tracked = element.tracking;
	const areas = (element.videoFx ?? []).filter(isPrivacyFx);

	const addArea = (point: { x: number; y: number }, follow: boolean) => {
		const area: ClipFx = {
			id: generateUUID(),
			type: privacy.type,
			amount: privacy.amount,
			enabled: true,
			region: { x: point.x, y: point.y, w: privacy.size, h: privacy.size * 1.15, oval: privacy.oval, follow },
		};
		patch({ videoFx: [...(element.videoFx ?? []), area] });
		toast.success(follow ? "The blur follows the tracked object" : "Area blurred");
	};

	/** New settings apply to every area of this clip, so they all match. A drag is one step of the history. */
	const changePrivacy = (next: Partial<typeof privacy>, isDragging = false) => {
		const merged = { ...privacy, ...next };
		setPrivacy(merged);
		if (areas.length === 0) return;
		editor.timeline.previewElements({
			updates: [
				{
					trackId,
					elementId: element.id,
					updates: {
						videoFx: (element.videoFx ?? []).map((fx) =>
							isPrivacyFx(fx) && fx.region
								? {
										...fx,
										type: merged.type,
										amount: merged.amount,
										region: { ...fx.region, w: merged.size, h: merged.size * 1.15, oval: merged.oval },
									}
								: fx,
						),
					},
				},
			],
		});
		if (!isDragging) editor.timeline.commitPreview();
	};

	return (
		<>
			<Section collapsible sectionKey={`${element.id}:stabilize`}>
				<SectionHeader>
					<SectionTitle>Stabilize</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-3">
						<p className="text-muted-foreground text-xs">Smooths shaky handheld video. The picture zooms in a little.</p>
						<div className="grid grid-cols-3 gap-1.5">
							{STRENGTHS.map((s) => (
								<button
									key={s.id}
									type="button"
									aria-pressed={strength === s.id}
									onClick={() => setStrength(s.id)}
									className={cn(
										"rounded-md border px-1 py-1 text-xs",
										strength === s.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
									)}
								>
									{s.label}
								</button>
							))}
						</div>
						<Button size="sm" disabled={busy} onClick={() => void stabilize()}>
							{stab ? "Stabilize again" : "Stabilize"}
						</Button>
						{stab && (
							<Button size="sm" variant="outline" disabled={busy} onClick={() => patch({ stabilize: undefined })}>
								Remove stabilization
							</Button>
						)}
					</div>
				</SectionContent>
			</Section>

			<Section collapsible sectionKey={`${element.id}:reframe`}>
				<SectionHeader>
					<SectionTitle>Auto reframe</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-3">
						<p className="text-muted-foreground text-xs">
							Turns a wide video into a tall or square one. The frame moves to where the action is.
						</p>
						<div className="grid grid-cols-3 gap-1.5">
							{[
								{ label: "9:16", width: 9, height: 16 },
								{ label: "1:1", width: 1, height: 1 },
								{ label: "4:5", width: 4, height: 5 },
							].map((shape) => (
								<Button
									key={shape.label}
									size="sm"
									variant="outline"
									disabled={busy}
									onClick={() => void reframe(shape)}
								>
									{shape.label}
								</Button>
							))}
						</div>
					</div>
				</SectionContent>
			</Section>

			<Section collapsible sectionKey={`${element.id}:tracking`}>
				<SectionHeader>
					<SectionTitle>Track motion</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-3">
						<p className="text-muted-foreground text-xs">
							Move the playhead to a frame where the object is visible, then click it on the preview. A text or sticker
							can then follow it.
						</p>
						<div className="flex flex-col gap-1.5">
							<div className="flex items-center justify-between text-xs">
								<span className="text-muted-foreground">Box size</span>
								<span dir="ltr">{`${Math.round(box * 100)}%`}</span>
							</div>
							<Slider
								value={[Math.round(box * 100)]}
								min={4}
								max={30}
								step={1}
								aria-label="Box size"
								onValueChange={([v]) => setBox(v / 100)}
							/>
						</div>
						<Button size="sm" disabled={busy} onClick={() => setPicking("track")}>
							{tracked ? "Track again" : "Pick the object on the preview"}
						</Button>
						{tracked && (
							<>
								<p className="text-xs" dir="ltr">
									{`${(tracked.times[tracked.times.length - 1] - tracked.times[0]).toFixed(1)}s tracked`}
								</p>
								<Button size="sm" variant="outline" disabled={busy} onClick={() => patch({ tracking: undefined })}>
									Remove tracking
								</Button>
							</>
						)}
					</div>
				</SectionContent>
			</Section>
			<Section collapsible sectionKey={`${element.id}:privacy`}>
				<SectionHeader>
					<SectionTitle>Hide faces & plates</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="flex flex-col gap-3">
						<p className="text-muted-foreground text-xs">
							Blurs part of the picture. After “Track motion” the blur moves with the object.
						</p>
						<div className="grid grid-cols-2 gap-1.5">
							{(
								[
									{ id: "privacy-blur", label: "Blur" },
									{ id: "privacy-pixelate", label: "Mosaic" },
								] as const
							).map((option) => (
								<button
									key={option.id}
									type="button"
									aria-pressed={privacy.type === option.id}
									onClick={() => changePrivacy({ type: option.id })}
									className={cn(
										"rounded-md border px-1 py-1 text-xs",
										privacy.type === option.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
									)}
								>
									{option.label}
								</button>
							))}
							{[
								{ oval: true, label: "Oval" },
								{ oval: false, label: "Box" },
							].map((option) => (
								<button
									key={option.label}
									type="button"
									aria-pressed={privacy.oval === option.oval}
									onClick={() => changePrivacy({ oval: option.oval })}
									className={cn(
										"rounded-md border px-1 py-1 text-xs",
										privacy.oval === option.oval ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
									)}
								>
									{option.label}
								</button>
							))}
						</div>
						<div className="flex flex-col gap-1.5">
							<div className="flex items-center justify-between text-xs">
								<span className="text-muted-foreground">Area size</span>
								<span dir="ltr">{`${Math.round(privacy.size * 100)}%`}</span>
							</div>
							<Slider
								value={[Math.round(privacy.size * 100)]}
								min={4}
								max={70}
								step={1}
								aria-label="Area size"
								onValueChange={([v]) => changePrivacy({ size: v / 100 }, true)}
								onValueCommit={([v]) => changePrivacy({ size: v / 100 })}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<div className="flex items-center justify-between text-xs">
								<span className="text-muted-foreground">Strength</span>
								<span dir="ltr">{`${Math.round(privacy.amount * 100)}%`}</span>
							</div>
							<Slider
								value={[Math.round(privacy.amount * 100)]}
								min={10}
								max={100}
								step={5}
								aria-label="Strength"
								onValueChange={([v]) => changePrivacy({ amount: v / 100 }, true)}
								onValueCommit={([v]) => changePrivacy({ amount: v / 100 })}
							/>
						</div>
						{tracked && (
							<Button
								size="sm"
								disabled={busy}
								onClick={() => addArea({ x: tracked.x[0], y: tracked.y[0] }, true)}
							>
								Blur the tracked object
							</Button>
						)}
						<Button size="sm" variant="outline" disabled={busy} onClick={() => setPicking("privacy")}>
							Pick an area to blur
						</Button>
						{areas.length > 0 && (
							<div className="flex flex-col gap-1">
								{areas.map((area, index) => (
									<div key={area.id} className="flex items-center justify-between rounded-md border px-2 py-1 text-xs">
										<span>{`${index + 1}. ${area.region?.follow ? "Follows the object" : "Fixed area"}`}</span>
										<button
											type="button"
											className="text-muted-foreground hover:text-foreground"
											aria-label="Remove area"
											onClick={() =>
												patch({ videoFx: (element.videoFx ?? []).filter((fx) => fx.id !== area.id) })
											}
										>
											<HugeiconsIcon icon={Cancel01Icon} className="size-4" />
										</button>
									</div>
								))}
							</div>
						)}
					</div>
				</SectionContent>
			</Section>
			{picking && (
				<PreviewPicker
					editor={editor}
					element={element}
					box={picking === "privacy" ? privacy.size : box}
					label={picking === "privacy" ? "Click the face or plate to blur, Esc to cancel" : undefined}
					onPick={(point) => {
						const mode = picking;
						setPicking(false);
						if (!point) return;
						if (mode === "privacy") addArea(point, false);
						else void track(point);
					}}
				/>
			)}
		</>
	);
}

/** A crosshair over the preview; a click returns the point in the clip's own frame (0..1). */
function PreviewPicker({
	editor,
	element,
	box,
	label,
	onPick,
}: {
	editor: EditorCore;
	element: VideoElement;
	box: number;
	label?: string;
	onPick: (point: { x: number; y: number } | null) => void;
}) {
	const [rect, setRect] = useState<DOMRect | null>(null);
	const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
	const onPickRef = useRef(onPick);
	onPickRef.current = onPick;

	useEffect(() => {
		const target = document.querySelector("[data-preview-canvas]");
		if (!target) {
			toast.error("The preview isn't visible");
			onPickRef.current(null);
			return;
		}
		setRect(target.getBoundingClientRect());
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onPickRef.current(null);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	if (!rect) return null;
	const canvas = editor.project.getActive().settings.canvasSize;
	const asset = assetOf(editor, element);
	const source = croppedSize({ width: asset?.width || canvas.width, height: asset?.height || canvas.height }, element.crop);
	const contain = Math.min(canvas.width / source.width, canvas.height / source.height);
	const scaleX = num(element.params["transform.scaleX"], 1);
	const scaleY = num(element.params["transform.scaleY"], scaleX);
	const shownWidth = source.width * contain * scaleX;
	const shownHeight = source.height * contain * scaleY;
	const pxPerCanvas = rect.width / canvas.width;
	// The box is a share of the whole picture.
	const whole = element.crop ? 1 - element.crop.left - element.crop.right : 1;
	const boxPx = (box * shownWidth * pxPerCanvas) / whole;

	return createPortal(
		<div
			className="fixed z-[300] cursor-crosshair"
			style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
			onMouseMove={(event) => setMouse({ x: event.clientX - rect.left, y: event.clientY - rect.top })}
			onMouseLeave={() => setMouse(null)}
			onContextMenu={(event) => {
				event.preventDefault();
				onPick(null);
			}}
			onClick={(event) => {
				const cx = ((event.clientX - rect.left) / rect.width - 0.5) * canvas.width;
				const cy = ((event.clientY - rect.top) / rect.height - 0.5) * canvas.height;
				const x = (cx - num(element.params["transform.positionX"], 0)) / shownWidth + 0.5;
				const y = (cy - num(element.params["transform.positionY"], 0)) / shownHeight + 0.5;
				if (x < 0 || y < 0 || x > 1 || y > 1) {
					toast.info("Click on the video itself");
					return;
				}
				onPick(outsideCrop({ x, y }, element.crop));
			}}
		>
			<div className="absolute inset-0 bg-black/20" />
			<div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-md bg-black/75 px-2 py-1 text-xs text-white">
				{label ?? "Click the object to track, Esc to cancel"}
			</div>
			{mouse && (
				<div
					className="pointer-events-none absolute border-2 border-yellow-300"
					style={{ left: mouse.x - boxPx / 2, top: mouse.y - boxPx / 2, width: boxPx, height: boxPx }}
				/>
			)}
		</div>,
		document.body,
	);
}

/** For texts, stickers and pictures: follow an object tracked in a video. */
export function FollowMotionSection({ element, trackId }: { element: TimelineElement; trackId: string }) {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const videos: VideoElement[] = [];
	for (const track of [tracks.main, ...tracks.overlay]) {
		for (const candidate of track.elements as TimelineElement[]) {
			if (candidate.type !== "video" || candidate.id === element.id || !candidate.tracking) continue;
			const overlaps =
				candidate.startTime < element.startTime + element.duration &&
				candidate.startTime + candidate.duration > element.startTime;
			if (overlaps) videos.push(candidate);
		}
	}
	if (videos.length === 0) return null;

	const follow = (video: VideoElement) => {
		if (!video.tracking) return;
		const asset = assetOf(editor, video);
		const canvas = editor.project.getActive().settings.canvasSize;
		const points = trackedPointsOnCanvas({
			video,
			tracking: video.tracking,
			source: { width: asset?.width || canvas.width, height: asset?.height || canvas.height },
			canvas,
		});
		const animations = followAnimations({ target: element, points });
		if (!animations) {
			toast.info("This clip and the tracked part don't overlap in time");
			return;
		}
		editor.timeline.updateElements({ updates: [{ trackId, elementId: element.id, patch: { animations } }] });
		toast.success("Following the tracked object");
	};

	return (
		<Section collapsible sectionKey={`${element.id}:follow`}>
			<SectionHeader>
				<SectionTitle>Follow motion</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-2">
					{videos.map((video) => (
						<Button key={video.id} size="sm" variant="outline" onClick={() => follow(video)}>
							<span className="truncate">{`Follow ${video.name}`}</span>
						</Button>
					))}
				</div>
			</SectionContent>
		</Section>
	);
}
