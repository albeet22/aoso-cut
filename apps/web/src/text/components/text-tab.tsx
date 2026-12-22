// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import {
	TextAlignCenterIcon,
	TextAlignLeftIcon,
	TextAlignRightIcon,
	TextBoldIcon,
	TextItalicIcon,
	TextStrikethroughIcon,
	TextUnderlineIcon,
} from "@hugeicons/core-free-icons";
import { ElementSetting } from "@/components/editor/panels/properties/components/element-params-tab";
import { ToolIcon } from "@/components/editor/panels/properties/components/transform-tab";
import {
	Section,
	SectionContent,
	SectionFields,
	SectionHeader,
	SectionTitle,
	StrengthSection,
	SwitchSection,
} from "@/components/section";
import { useEditor } from "@/editor/use-editor";
import type { ParamValue } from "@/params";
import type { TextElement } from "@/timeline";
import { ReadAloudButton } from "@/tts/read-aloud-button";
import { LetterAnimSection } from "./letter-anim-section";
import { TextTransparencySection } from "./text-transparency-section";

const ALIGNMENTS = [
	{ value: "left", label: "Left", icon: TextAlignLeftIcon },
	{ value: "center", label: "Center", icon: TextAlignCenterIcon },
	{ value: "right", label: "Right", icon: TextAlignRightIcon },
] as const;

/** Everything about a text: its words, its letters, and what is put around them. */
export function TextTab({ element, trackId }: { element: TextElement; trackId: string }) {
	const editor = useEditor();
	const { params } = element;

	const set = (values: Record<string, ParamValue>) => {
		const [saved] = editor.timeline.getElementsWithTracks({ elements: [{ trackId, elementId: element.id }] });
		editor.timeline.updateElements({
			updates: [{ trackId, elementId: element.id, patch: { params: { ...(saved?.element.params ?? params), ...values } } }],
		});
	};
	const setting = (name: string, label?: string) => (
		<ElementSetting key={name} element={element} trackId={trackId} name={name} label={label} />
	);
	const strength = (name: string) => ({
		name,
		strength: Number(params[name] ?? 0),
		onChange: (value: number) => set({ [name]: value }),
	});
	const flag = (name: string) => ({
		name,
		isOn: params[name] === true,
		onChange: (isOn: boolean) => set({ [name]: isOn }),
	});

	const isBold = params.fontWeight === "bold";
	const isItalic = params.fontStyle === "italic";
	const decoration = params.textDecoration ?? "none";
	const alignment = params.textAlign ?? "center";

	return (
		<>
			<Section sectionKey={`${element.id}:text`}>
				<SectionContent className="pt-4">
					<SectionFields>
						{setting("content")}
						{setting("fontFamily", "Font")}
						{setting("fontSize")}
						<div className="flex items-center justify-between" dir="ltr" data-setting="style">
							<div className="bg-accent flex rounded-md">
								<ToolIcon label="Bold" icon={TextBoldIcon} aria-pressed={isBold} onClick={() => set({ fontWeight: isBold ? "normal" : "bold" })} />
								<ToolIcon label="Italic" icon={TextItalicIcon} aria-pressed={isItalic} onClick={() => set({ fontStyle: isItalic ? "normal" : "italic" })} />
								<ToolIcon
									label="Underline"
									icon={TextUnderlineIcon}
									aria-pressed={decoration === "underline"}
									onClick={() => set({ textDecoration: decoration === "underline" ? "none" : "underline" })}
								/>
								<ToolIcon
									label="Strikethrough"
									icon={TextStrikethroughIcon}
									aria-pressed={decoration === "line-through"}
									onClick={() => set({ textDecoration: decoration === "line-through" ? "none" : "line-through" })}
								/>
							</div>
							<div className="bg-accent flex rounded-md">
								{ALIGNMENTS.map(({ value, label, icon }) => (
									<ToolIcon key={value} label={label} icon={icon} aria-pressed={alignment === value} onClick={() => set({ textAlign: value })} />
								))}
							</div>
						</div>
						{setting("color")}
						{setting("wrap")}
					</SectionFields>
				</SectionContent>
			</Section>

			<StrengthSection title="Outline" first={6} {...strength("stroke.width")}>
				{setting("stroke.color", "Color")}
				{setting("stroke.width", "Width")}
			</StrengthSection>
			<SwitchSection title="Shadow" {...flag("shadow.enabled")}>
				{setting("shadow.color", "Color")}
				{setting("shadow.blur", "Softness")}
				{setting("shadow.offsetX", "Left / right")}
				{setting("shadow.offsetY", "Up / down")}
			</SwitchSection>
			<SwitchSection title="Background" {...flag("background.enabled")}>
				{setting("background.color", "Color")}
				{setting("background.cornerRadius", "Rounded corners")}
				{setting("background.paddingX", "Room at the sides")}
				{setting("background.paddingY", "Room above and below")}
				{setting("background.offsetX", "Left / right")}
				{setting("background.offsetY", "Up / down")}
			</SwitchSection>
			<SwitchSection title="Glow" {...flag("glow.enabled")}>
				{setting("glow.color", "Color")}
				{setting("glow.size", "Size")}
			</SwitchSection>
			<SwitchSection title="Gradient" {...flag("gradient.enabled")}>
				{setting("gradient.color", "Second color")}
				{setting("gradient.angle", "Angle")}
			</SwitchSection>
			<StrengthSection title="Curve" first={40} {...strength("curve.amount")}>
				{setting("curve.amount", "Amount")}
				{setting("curve.style", "Shape")}
			</StrengthSection>
			<StrengthSection title="3D depth" first={6} {...strength("extrude.depth")}>
				{setting("extrude.color", "Color")}
				{setting("extrude.depth", "Amount")}
			</StrengthSection>
			<Section collapsible defaultOpen={false} sectionKey={`${element.id}:spacing`}>
				<SectionHeader>
					<SectionTitle>Spacing</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<SectionFields>
						{setting("letterSpacing", "Between letters")}
						{setting("lineHeight", "Between lines")}
					</SectionFields>
				</SectionContent>
			</Section>
			<TextTransparencySection element={element} trackId={trackId} />
			<LetterAnimSection element={element} trackId={trackId} />
			<ReadAloudButton element={element} />
		</>
	);
}
