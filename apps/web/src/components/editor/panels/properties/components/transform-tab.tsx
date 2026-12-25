// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { type ComponentProps, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	AlignBottomIcon,
	AlignHorizontalCenterIcon,
	AlignLeftIcon,
	AlignRightIcon,
	AlignTopIcon,
	AlignVerticalCenterIcon,
	FlipHorizontalIcon,
	FlipVerticalIcon,
	Link02Icon,
	RotateClockwiseIcon,
	Unlink02Icon,
} from "@hugeicons/core-free-icons";
import { MIN_TRANSFORM_SCALE, MAX_TRANSFORM_SCALE } from "@/animation/transform";
import { Section, SectionContent, SectionFields } from "@/components/section";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useEditor } from "@/editor/use-editor";
import type { NumberParamDefinition } from "@/params";
import { getElementParam } from "@/params/registry";
import { type FrameSide, moveToSide, shortTurn, sizeFor } from "@/preview/arrange";
import { getElementBounds, getVisibleElementsWithBounds } from "@/preview/element-bounds";
import { openCrop } from "@/crop/components/crop-dialog";
import { movedOver } from "@/stage/matrix";
import type { ImageElement, TimelineElement, VideoElement, VisualElement } from "@/timeline";
import { keyframesAt, negatedPatch, numberAt, valuesPatch } from "@/timeline/clip-values";
import { cn } from "@/utils/ui";
import { useElementPlayhead } from "../hooks/use-element-playhead";
import { ElementSetting } from "./element-params-tab";
import { KeyframeToggle } from "./keyframe-toggle";
import { NumberBox, NumberRow } from "./number-row";

const SCALE = ["transform.scaleX", "transform.scaleY"] as const;
const POSITION = ["transform.positionX", "transform.positionY"] as const;
const ROTATE = "transform.rotate";

const size = (key: string, label: string): NumberParamDefinition => ({
	key,
	label,
	type: "number",
	default: 1,
	min: MIN_TRANSFORM_SCALE,
	max: MAX_TRANSFORM_SCALE,
	step: 0.01,
	look: { times: 100, unit: "%", slider: [0.1, 10], ratio: true },
});
const SIZE = size("size", "Size");
const WIDTH = size("width", "Width");
const HEIGHT = size("height", "Height");

const SIDES: Array<Array<{ side: FrameSide; label: string; icon: typeof AlignLeftIcon }>> = [
	[
		{ side: "left", label: "Align left", icon: AlignLeftIcon },
		{ side: "center", label: "Centre across", icon: AlignHorizontalCenterIcon },
		{ side: "right", label: "Align right", icon: AlignRightIcon },
	],
	[
		{ side: "top", label: "Align top", icon: AlignTopIcon },
		{ side: "middle", label: "Centre down", icon: AlignVerticalCenterIcon },
		{ side: "bottom", label: "Align bottom", icon: AlignBottomIcon },
	],
];

/** Where a clip stands in the frame: how large, where, and turned how. */
export function TransformTab({ element, trackId }: { element: VisualElement; trackId: string }) {
	const editor = useEditor();
	const canvasSize = useEditor((e) => e.project.getActive().settings.canvasSize);
	const { localTime, isPlayheadWithinElementRange: isInside } = useElementPlayhead({
		startTime: element.startTime,
		duration: element.duration,
	});
	const now = (name: string) => numberAt(element, name, localTime);
	const scaleX = now(SCALE[0]);
	const scaleY = now(SCALE[1]);
	const isEven = Math.abs(Math.abs(scaleX) - Math.abs(scaleY)) < 0.005;
	const [apart, setApart] = useState(false);
	const isApart = apart || !isEven;
	const isMedia = element.type === "video" || element.type === "image";

	const patch = (values: Record<string, number>) =>
		valuesPatch({ clip: element, values, localTime, isPlayheadInside: isInside });
	const preview = (updates: Partial<TimelineElement>) =>
		editor.timeline.previewElements({ updates: [{ trackId, elementId: element.id, updates }] });
	const commit = () => editor.timeline.commitPreview();
	/** A button: one change, one step of the history. */
	const apply = (updates: Partial<TimelineElement>) => {
		preview(updates);
		commit();
	};

	/** The size without the mirroring, and back again. */
	const signed = (value: number, current: number) => (current < 0 ? -value : value);
	const setSize = (value: number) => {
		const ratio = Math.abs(scaleY) / Math.abs(scaleX || 1) || 1;
		preview(patch({ [SCALE[0]]: signed(value, scaleX), [SCALE[1]]: signed(value * ratio, scaleY) }));
	};

	const bounds = () =>
		getElementBounds({
			element,
			canvasSize,
			localTime,
			mediaAsset: "mediaId" in element ? editor.media.getAssets().find((asset) => asset.id === element.mediaId) : null,
		});

	const cover = (mode: "fit" | "fill") => {
		const box = bounds();
		if (!box) return;
		const value = sizeFor({
			mode,
			size: { width: Math.abs(box.width / scaleX), height: Math.abs(box.height / scaleY) },
			frame: canvasSize,
			rotation: box.rotation,
		});
		apply(
			patch({
				[SCALE[0]]: signed(value, scaleX),
				[SCALE[1]]: signed(value, scaleY),
				[POSITION[0]]: 0,
				[POSITION[1]]: 0,
			}),
		);
	};

	const moveTo = (side: FrameSide) => {
		// Where it is seen: carried along by another clip, or through a camera.
		const seen = getVisibleElementsWithBounds({
			tracks: editor.timeline.getPreviewTracks() ?? editor.scenes.getActiveScene().tracks,
			currentTime: Math.min(Math.max(editor.playback.getCurrentTime(), element.startTime), element.startTime + element.duration - 1),
			canvasSize,
			mediaAssets: editor.media.getAssets(),
		}).find((item) => item.elementId === element.id);
		const box = seen?.bounds ?? bounds();
		if (!box) return;
		const to = movedOver(
			seen?.ground ?? null,
			{ x: now(POSITION[0]), y: now(POSITION[1]) },
			moveToSide({ bounds: box, frame: canvasSize, side }),
		);
		apply(patch({ [POSITION[0]]: to.x, [POSITION[1]]: to.y }));
	};

	const keyframes = (names: readonly string[], title: string) => {
		const here = isInside ? keyframesAt(element, names, localTime) : [];
		return (
			<KeyframeToggle
				isActive={here.length > 0}
				isDisabled={!isInside}
				title={title}
				onToggle={() => {
					if (here.length > 0) {
						editor.timeline.removeKeyframes({
							keyframes: here.map((keyframe) => ({ trackId, elementId: element.id, ...keyframe })),
						});
						return;
					}
					editor.timeline.upsertKeyframes({
						keyframes: names.map((propertyPath) => ({
							trackId,
							elementId: element.id,
							propertyPath,
							time: localTime,
							value: now(propertyPath),
						})),
					});
				}}
			/>
		);
	};

	const chain = (
		<ToolIcon
			label="Keep width and height together"
			icon={isApart ? Unlink02Icon : Link02Icon}
			aria-pressed={!isApart}
			className={cn("size-7", isApart ? "text-muted-foreground" : "text-foreground")}
			onClick={() => {
				if (!isApart) {
					setApart(true);
					return;
				}
				setApart(false);
				if (!isEven) apply(patch({ [SCALE[1]]: signed(Math.abs(scaleX), scaleY) }));
			}}
		/>
	);

	return (
		<Section sectionKey={`${element.id}:transform`}>
			<SectionContent className="pt-4">
				<SectionFields>
					<div className="flex items-center gap-1.5">
						{isMedia && (
							<>
								<Button variant="secondary" size="sm" className="h-7 px-2.5 text-xs" onClick={() => cover("fit")}>
									Fit
								</Button>
								<Button variant="secondary" size="sm" className="h-7 px-2.5 text-xs" onClick={() => cover("fill")}>
									Fill
								</Button>
								<Button
									variant="secondary"
									size="sm"
									className="h-7 px-2.5 text-xs"
									onClick={() => openCrop({ trackId, element: element as VideoElement | ImageElement })}
								>
									Crop
								</Button>
							</>
						)}
						<span className="ms-auto flex items-center gap-1" dir="ltr">
							<ToolIcon label="Mirror" icon={FlipHorizontalIcon} aria-pressed={scaleX < 0} onClick={() => apply(negatedPatch(element, SCALE[0]))} />
							<ToolIcon label="Flip upside down" icon={FlipVerticalIcon} aria-pressed={scaleY < 0} onClick={() => apply(negatedPatch(element, SCALE[1]))} />
							<ToolIcon label="Turn 90°" icon={RotateClockwiseIcon} onClick={() => apply(patch({ [ROTATE]: shortTurn(now(ROTATE) + 90) }))} />
						</span>
					</div>

					{isApart ? (
						<>
							<NumberRow
								param={WIDTH}
								value={Math.abs(scaleX)}
								onPreview={(value) => preview(patch({ [SCALE[0]]: signed(value, scaleX) }))}
								onCommit={commit}
								before={keyframes(SCALE, "Keyframe: Size")}
								after={chain}
							/>
							<NumberRow
								param={HEIGHT}
								value={Math.abs(scaleY)}
								onPreview={(value) => preview(patch({ [SCALE[1]]: signed(value, scaleY) }))}
								onCommit={commit}
							/>
						</>
					) : (
						<NumberRow
							param={SIZE}
							value={Math.abs(scaleX)}
							onPreview={setSize}
							onCommit={commit}
							before={keyframes(SCALE, "Keyframe: Size")}
							after={chain}
						/>
					)}

					<div className="flex flex-col gap-2" data-setting="position">
						<div className="flex min-h-7 items-center gap-1.5">
							{keyframes(POSITION, "Keyframe: Position")}
							<Label className="leading-5">Position</Label>
						</div>
						<div className="flex gap-2" dir="ltr">
							{POSITION.map((name, i) => {
								const param = getElementParam({ element, key: name });
								if (param?.type !== "number") return null;
								return (
									<NumberBox
										key={name}
										param={param}
										icon={i === 0 ? "X" : "Y"}
										value={now(name)}
										onPreview={(value) => preview(patch({ [name]: value }))}
										onCommit={commit}
										className="flex-1"
									/>
								);
							})}
						</div>
						<div className="flex justify-between" dir="ltr">
							{SIDES.map((group) => (
								<div key={group[0].side} className="bg-accent flex rounded-md">
									{group.map(({ side, label, icon }) => (
										<ToolIcon key={side} label={label} icon={icon} onClick={() => moveTo(side)} />
									))}
								</div>
							))}
						</div>
					</div>

					<ElementSetting element={element} trackId={trackId} name={ROTATE} label="Turn" />
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

/** A small square button with a picture, named for those who hover or can't see it. */
export function ToolIcon({
	label,
	icon,
	...props
}: { label: string; icon: typeof AlignLeftIcon } & Omit<ComponentProps<typeof Button>, "children">) {
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={label}
			title={label}
			className="text-muted-foreground hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background size-7 rounded-md"
			{...props}
		>
			<HugeiconsIcon icon={icon} className="size-4" />
		</Button>
	);
}
