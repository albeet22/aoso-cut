"use client";

import type { MaskableElement } from "@/timeline";
import type { Mask, MaskType, TextMask } from "@/masks/types";
import type { NumberParamDefinition, ParamDefinition, SelectParamDefinition } from "@/params";
import {
	buildDefaultMaskInstance,
	getMaskDefinition,
	getMaskDefinitionsForMenu,
} from "@/masks";
import { useEditor } from "@/editor/use-editor";
import { useElementPreview } from "@/timeline/hooks/use-element-preview";
import { useMenuPreview } from "@/editor/use-menu-preview";
import { getVisibleElementsWithBounds } from "@/preview/element-bounds";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	Delete02Icon,
	PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { FontPicker } from "@/components/ui/font-picker";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import {
	Section,
	SectionContent,
	SectionField,
	SectionFields,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { usePropertyDraft } from "@/components/editor/panels/properties/hooks/use-property-draft";
import { NumberRow, SettingRow } from "@/components/editor/panels/properties/components/number-row";
import { PropertyParamField } from "@/components/editor/panels/properties/components/property-param-field";
import { DeepSetting, DeepSettingBox } from "@/components/editor/panels/properties/components/deep-setting";
import { KeyframeToggle } from "@/components/editor/panels/properties/components/keyframe-toggle";
import { useElementPlayhead } from "@/components/editor/panels/properties/hooks/use-element-playhead";
import { keyframesAt } from "@/timeline/clip-values";
import { maskPath, masksAt } from "@/timeline/deep-settings";
import { OcShapesIcon } from "@/components/icons";

type MasksTabProps = {
	element: MaskableElement;
	trackId: string;
};

type MaskItemProps = {
	trackId: string;
	/** The clip as it is right now. */
	element: MaskableElement;
	mask: Mask;
	previewParam: (key: string) => (value: number | string | boolean) => void;
	onCommit: () => void;
};

type EmptyViewProps = {
	onAddMask: () => void;
};

type PreviewParamHandler = (
	key: string,
) => (value: number | string | boolean) => void;

type RegisteredMaskDefinition = ReturnType<typeof getMaskDefinition>;

function isTextMask(mask: Mask): mask is TextMask {
	return mask.type === "text";
}

function withPreviewedMaskParam({
	mask,
	key,
	value,
}: {
	mask: Mask;
	key: string;
	value: number | string | boolean;
}): Mask {
	switch (mask.type) {
		case "split":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "cinematic-bars":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "rectangle":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "ellipse":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "heart":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "diamond":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "star":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "text":
			return { ...mask, params: { ...mask.params, [key]: value } };
		case "freeform":
			return { ...mask, params: { ...mask.params, [key]: value } };
	}
}

export function MasksTab({ element, trackId }: MasksTabProps) {
	const editor = useEditor();
	const { renderElement, previewUpdates, commit } =
		useElementPreview<MaskableElement>({
			trackId,
			elementId: element.id,
			fallback: element,
		});
	const maskDefs = getMaskDefinitionsForMenu();
	const tracks = useEditor(
		(e) => e.timeline.getPreviewTracks() ?? e.scenes.getActiveScene().tracks,
	);
	const currentTime = useEditor((e) => e.playback.getCurrentTime());
	const mediaAssets = useEditor((e) => e.media.getAssets());
	const canvasSize = useEditor(
		(e) => e.project.getActive().settings.canvasSize,
	);
	const masks = element.masks ?? [];
	const renderMasks = renderElement.masks ?? masks;
	const hasMask = masks.length > 0;
	const { onPointerLeave, onOpenChange, markCommitted } = useMenuPreview();
	const [isDropdownOpen, setIsDropdownOpen] = useState(false);
	const elementBounds = useMemo(() => {
		const clampedTime = Math.min(
			Math.max(currentTime, element.startTime),
			element.startTime + element.duration - 1,
		);

		return (
			getVisibleElementsWithBounds({
				tracks,
				currentTime: clampedTime,
				canvasSize,
				mediaAssets,
			}).find(
				(item) => item.trackId === trackId && item.elementId === element.id,
			)?.bounds ?? null
		);
	}, [
		canvasSize,
		currentTime,
		element.duration,
		element.id,
		element.startTime,
		mediaAssets,
		trackId,
		tracks,
	]);

	const handleDropdownOpenChange = (open: boolean) => {
		if (hasMask && open) return;
		setIsDropdownOpen(open);
		onOpenChange(open);
	};

	const previewMask = ({ maskType }: { maskType: MaskType }) => {
		editor.timeline.previewElements({
			updates: [
				{
					trackId,
					elementId: element.id,
					updates: {
						masks: [
							buildDefaultMaskInstance({
								maskType,
								elementSize: elementBounds
									? {
											width: elementBounds.width,
											height: elementBounds.height,
										}
									: undefined,
							}),
						],
					} as Partial<MaskableElement>,
				},
			],
		});
	};

	const commitMask = ({ maskType }: { maskType: MaskType }) => {
		if (editor.timeline.isPreviewActive()) {
			editor.timeline.commitPreview();
		} else {
			editor.timeline.updateElements({
				updates: [
					{
						trackId,
						elementId: element.id,
						patch: {
							masks: [
								buildDefaultMaskInstance({
									maskType,
									elementSize: elementBounds
										? {
												width: elementBounds.width,
												height: elementBounds.height,
											}
										: undefined,
								}),
							],
						} as Partial<MaskableElement>,
					},
				],
			});
		}
		markCommitted();
		setIsDropdownOpen(false);
	};

	const previewMaskParam =
		({ index, key }: { index: number; key: string }) =>
		(value: number | string | boolean) => {
			if (!renderMasks[index]) {
				return;
			}

			const updatedMasks = renderMasks.map((existingMask, maskIndex) =>
				maskIndex !== index
					? existingMask
					: withPreviewedMaskParam({ mask: existingMask, key, value }),
			);

			previewUpdates({ masks: updatedMasks });
		};

	return (
		<div className="flex flex-col h-full">
			<div className="border-b px-3.5 h-11 shrink-0 flex items-center justify-between gap-2">
				<SectionTitle>Masks</SectionTitle>
				<DropdownMenu
					open={hasMask ? false : isDropdownOpen}
					onOpenChange={handleDropdownOpenChange}
				>
					{hasMask ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<span className="inline-flex">
									<Button
										variant="ghost"
										size="icon"
										disabled
										aria-label="Add mask"
									>
										<HugeiconsIcon icon={PlusSignIcon} className="size-3.5!" />
									</Button>
								</span>
							</TooltipTrigger>
							<TooltipContent className="max-w-56 text-balance">
								Only one mask is supported right now. If you need more,
								duplicate the clip and apply a different mask to each copy.
							</TooltipContent>
						</Tooltip>
					) : (
						<DropdownMenuTrigger asChild>
							<Button variant="ghost" size="icon" aria-label="Add mask">
								<HugeiconsIcon icon={PlusSignIcon} className="size-3.5!" />
							</Button>
						</DropdownMenuTrigger>
					)}
					<DropdownMenuContent className="w-40" onPointerLeave={onPointerLeave}>
						{maskDefs.map((definition) => (
							<DropdownMenuItem
								key={definition.type}
								onPointerEnter={() =>
									previewMask({ maskType: definition.type })
								}
								onClick={() => commitMask({ maskType: definition.type })}
							>
								<HugeiconsIcon {...definition.icon} />
								{definition.name}
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			</div>

			{masks.length === 0 ? (
				<EmptyView onAddMask={() => setIsDropdownOpen(true)} />
			) : (
				masks.map((mask, index) => (
					<MaskItem
						key={mask.id}
						trackId={trackId}
						element={renderElement}
						mask={renderMasks[index] ?? mask}
						previewParam={(paramKey) =>
							previewMaskParam({ index, key: paramKey })
						}
						onCommit={commit}
					/>
				))
			)}
		</div>
	);
}

function MaskItem({
	trackId,
	element,
	mask,
	previewParam,
	onCommit,
}: MaskItemProps) {
	const editor = useEditor();
	const elementId = element.id;
	const definition = getMaskDefinition(mask.type);

	return (
		<Section sectionKey={`mask-item:${mask.id}`} showTopBorder={false}>
			<SectionHeader
				trailing={
						<Button
							variant="ghost"
							size="icon"
							aria-label={`Remove ${definition.name} mask`}
							onClick={() =>
								editor.timeline.removeMask({
									trackId,
									elementId,
									maskId: mask.id,
								})
							}
						>
							<HugeiconsIcon icon={Delete02Icon} />
						</Button>
				}
			>
				<div className="flex items-center gap-2">
					<HugeiconsIcon {...definition.icon} size={14} />
					<SectionTitle className="capitalize font-normal">
						{definition.name}
					</SectionTitle>
				</div>
			</SectionHeader>
			<SectionContent>
				<MaskParamsFields
					element={element}
					trackId={trackId}
					mask={mask}
					definition={definition}
					previewParam={previewParam}
					onCommit={onCommit}
					onInvert={() => editor.timeline.toggleMaskInverted({ trackId, elementId, maskId: mask.id })}
				/>
			</SectionContent>
		</Section>
	);
}

/** How far the sliders go; the boxes take more. */
const SIDE_ENDS = [0.05, 1.5] as const;
const SCALE_ENDS = [0.1, 3] as const;

function MaskParamsFields({
	element,
	trackId,
	mask,
	definition,
	previewParam,
	onCommit,
	onInvert,
}: {
	element: MaskableElement;
	trackId: string;
	mask: Mask;
	definition: RegisteredMaskDefinition;
	previewParam: PreviewParamHandler;
	onCommit: () => void;
	onInvert: () => void;
}) {
	/** What a row needs to show and change this number of the mask. */
	const number = (key: string) => ({ element, trackId, path: maskPath(mask.id, key) });
	const row = (key: string, label?: string, ends?: readonly [number, number]) => (
		<DeepSetting key={key} {...number(key)} label={label} ends={ends} />
	);
	const { features } = definition;
	const strokeAlign = definition.params.find(
		(param): param is SelectParamDefinition<string> =>
			param.key === "strokeAlign" && param.type === "select",
	);

	return (
		<SectionFields>
			{isTextMask(mask) ? (
				<TextMaskFields mask={mask} previewParam={previewParam} onCommit={onCommit}>
					{row("fontSize", "Font size")}
				</TextMaskFields>
			) : null}
			{features.hasPosition && (
				<SectionField label="Position" beforeLabel={<MaskPositionKeys element={element} trackId={trackId} maskId={mask.id} />}>
					<div className="flex gap-2" dir="ltr">
						<DeepSettingBox {...number("centerX")} icon="X" />
						<DeepSettingBox {...number("centerY")} icon="Y" />
					</div>
				</SectionField>
			)}
			{(features.sizeMode === "width-height" || features.sizeMode === "width-only") && row("width", "Width", SIDE_ENDS)}
			{(features.sizeMode === "width-height" || features.sizeMode === "height-only") && row("height", "Height", SIDE_ENDS)}
			{features.sizeMode === "uniform" && row("scale", "Size", SCALE_ENDS)}
			{features.hasRotation && row("rotation", "Turn")}
			{row("feather")}
			<SettingRow label="Invert" name="inverted">
				<Switch checked={mask.params.inverted} aria-label="Invert" onCheckedChange={onInvert} />
			</SettingRow>
			{row("strokeWidth", "Outline")}
			{mask.params.strokeWidth > 0 && (
				<PropertyParamField
					param={STROKE_COLOR_PARAM}
					value={mask.params.strokeColor}
					onPreview={(color) => previewParam("strokeColor")(color)}
					onCommit={onCommit}
				/>
			)}
			{mask.params.strokeWidth > 0 && strokeAlign && (
				<PropertyParamField
					param={strokeAlign}
					label="Outline side"
					value={mask.params.strokeAlign}
					onPreview={(value) => previewParam("strokeAlign")(value)}
					onCommit={onCommit}
				/>
			)}
		</SectionFields>
	);
}

/** One button for both numbers of a mask's place. */
function MaskPositionKeys({ element, trackId, maskId }: { element: MaskableElement; trackId: string; maskId: string }) {
	const editor = useEditor();
	const { localTime, isPlayheadWithinElementRange: isInside } = useElementPlayhead(element);
	const names = ["centerX", "centerY"].map((key) => maskPath(maskId, key));
	const here = isInside ? keyframesAt(element, names, localTime) : [];
	return (
		<KeyframeToggle
			isActive={here.length > 0}
			isDisabled={!isInside}
			title="Keyframe: Position"
			onToggle={() => {
				if (here.length > 0) {
					editor.timeline.removeKeyframes({
						keyframes: here.map((keyframe) => ({ trackId, elementId: element.id, ...keyframe })),
					});
					return;
				}
				const now = masksAt(element.masks ?? [], element.animations, localTime).find((mask) => mask.id === maskId);
				if (!now) return;
				editor.timeline.upsertKeyframes({
					keyframes: ["centerX", "centerY"].map((key) => ({
						trackId,
						elementId: element.id,
						propertyPath: maskPath(maskId, key),
						time: localTime,
						value: (now.params as unknown as Record<string, number>)[key],
					})),
				});
			}}
		/>
	);
}

const STROKE_COLOR_PARAM: ParamDefinition = {
	key: "strokeColor",
	label: "Outline color",
	type: "color",
	default: "#ffffff",
};

const LETTER_SPACING_PARAM: NumberParamDefinition = {
	key: "letterSpacing",
	label: "Between letters",
	type: "number",
	default: 0,
	min: -100,
	max: 500,
	step: 1,
	look: { slider: [-10, 40] },
};

const LINE_HEIGHT_PARAM: NumberParamDefinition = {
	key: "lineHeight",
	label: "Between lines",
	type: "number",
	default: 1.2,
	min: 0.1,
	max: 10,
	step: 0.1,
	look: { slider: [0.5, 3] },
};

function TextMaskFields({
	mask,
	previewParam,
	onCommit,
	children,
}: {
	mask: TextMask;
	previewParam: PreviewParamHandler;
	onCommit: () => void;
	/** The size of the letters. */
	children: ReactNode;
}) {
	const content = usePropertyDraft({
		displayValue: mask.params.content,
		parse: (input) => input,
		onPreview: (value) => previewParam("content")(value),
		onCommit,
	});

	return (
		<>
			<SectionField label="Content">
				<Textarea
					value={content.displayValue}
					className="min-h-20"
					onFocus={content.onFocus}
					onChange={content.onChange}
					onBlur={content.onBlur}
				/>
			</SectionField>
			<SectionField label="Font">
				<FontPicker
					defaultValue={mask.params.fontFamily}
					onValueChange={(value) => {
						previewParam("fontFamily")(value);
						onCommit();
					}}
				/>
			</SectionField>
			{children}
			<NumberRow
				param={LETTER_SPACING_PARAM}
				value={mask.params.letterSpacing ?? 0}
				onPreview={previewParam("letterSpacing")}
				onCommit={onCommit}
			/>
			<NumberRow
				param={LINE_HEIGHT_PARAM}
				value={mask.params.lineHeight ?? 1.2}
				onPreview={previewParam("lineHeight")}
				onCommit={onCommit}
			/>
		</>
	);
}

function EmptyView({ onAddMask }: EmptyViewProps) {
	return (
		<div className="flex flex-col h-full items-center justify-center gap-4 text-center">
			<OcShapesIcon className="size-10 text-muted-foreground" strokeWidth={1} />
			<div className="flex flex-col gap-2">
				<h3 className="font-medium text-foreground">No masks</h3>
				<p className="text-muted-foreground text-sm text-balance max-w-40">
					Add a mask to hide or reveal parts of this layer.
				</p>
			</div>
			<Button variant="default" size="sm" onClick={onAddMask}>
				Add mask
			</Button>
		</div>
	);
}
