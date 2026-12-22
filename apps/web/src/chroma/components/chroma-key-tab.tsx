// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEditor } from "@/editor/use-editor";
import { CutoutSection } from "@/cutout/cutout-section";
import type { ClipFx } from "@/fx/definitions";
import type { ImageElement, VideoElement } from "@/timeline";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
	Section,
	SectionContent,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { cn } from "@/utils/ui";

const CHROMA_TYPE = "chroma-key";

const SWATCHES = [
	{ color: "#00b140", label: "Green" },
	{ color: "#00ff00", label: "Bright green" },
	{ color: "#0047bb", label: "Blue" },
	{ color: "#ff00ff", label: "Magenta" },
];

const DEFAULT_KEY: Omit<ClipFx, "id"> = {
	type: CHROMA_TYPE,
	amount: 0.55,
	enabled: true,
	color: "#00b140",
	soft: 0.2,
	spill: 0.5,
};

type EyeDropperWindow = Window & {
	EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
};

/** Green / blue screen removal for a video or image clip. */
export function ChromaKeyTab({
	element,
	trackId,
}: {
	element: VideoElement | ImageElement;
	trackId: string;
}) {
	const editor = useEditor();
	const list = element.videoFx ?? [];
	const key = list.find((fx) => fx.type === CHROMA_TYPE);
	const enabled = Boolean(key?.enabled);

	/** Live changes (dragging) go through a preview; the release is one undo step. */
	const save = (next: ClipFx[], pushHistory = true) => {
		const update = { videoFx: next.length > 0 ? next : undefined };
		const preview = () =>
			editor.timeline.previewElements({
				updates: [{ trackId, elementId: element.id, updates: update }],
			});
		if (!pushHistory) {
			preview();
			return;
		}
		if (editor.timeline.isPreviewActive()) {
			preview();
			editor.timeline.commitPreview();
			return;
		}
		editor.timeline.updateElements({
			updates: [{ trackId, elementId: element.id, patch: update }],
		});
	};

	const patch = (changes: Partial<ClipFx>, pushHistory = true) => {
		if (!key) {
			// The key runs first, so other effects see the cut-out picture.
			save(
				[{ id: Math.random().toString(36).slice(2, 10), ...DEFAULT_KEY, ...changes }, ...list],
				pushHistory,
			);
			return;
		}
		save(
			list.map((fx) => (fx.type === CHROMA_TYPE ? { ...fx, ...changes } : fx)),
			pushHistory,
		);
	};

	const remove = () => save(list.filter((fx) => fx.type !== CHROMA_TYPE));

	const pickFromScreen = async () => {
		const EyeDropper = (window as EyeDropperWindow).EyeDropper;
		if (!EyeDropper) return;
		try {
			const { sRGBHex } = await new EyeDropper().open();
			patch({ color: sRGBHex, enabled: true });
		} catch {
			// The user pressed Escape.
		}
	};

	const canPick =
		typeof window !== "undefined" && Boolean((window as EyeDropperWindow).EyeDropper);
	const color = key?.color ?? DEFAULT_KEY.color ?? "#00b140";

	return (
		<>
		<CutoutSection element={element} trackId={trackId} />
		<Section collapsible sectionKey={`${element.id}:chroma`}>
			<SectionHeader>
				<SectionTitle>Chroma key</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-4">
					<div className="flex items-center justify-between">
						<span className="text-sm">Remove background colour</span>
						<Switch
							checked={enabled}
							aria-label="Remove background colour"
							onCheckedChange={(checked) => patch({ enabled: checked })}
						/>
					</div>

					<div className="flex flex-col gap-2">
						<span className="text-muted-foreground text-xs">Colour to remove</span>
						<div className="flex items-center gap-2">
							{SWATCHES.map((swatch) => (
								<button
									key={swatch.color}
									type="button"
									title={swatch.label}
									aria-label={swatch.label}
									onClick={() => patch({ color: swatch.color, enabled: true })}
									className={cn(
										"size-7 rounded-md border-2",
										color.toLowerCase() === swatch.color
											? "border-primary"
											: "border-transparent",
									)}
									style={{ backgroundColor: swatch.color }}
								/>
							))}
							<label
								className="relative size-7 cursor-pointer overflow-hidden rounded-md border"
								title="Custom colour"
								style={{ backgroundColor: color }}
							>
								<input
									type="color"
									value={color}
									onChange={(event) =>
										patch({ color: event.target.value, enabled: true }, false)
									}
									onBlur={(event) => patch({ color: event.target.value, enabled: true })}
									className="absolute inset-0 cursor-pointer opacity-0"
									aria-label="Custom colour"
								/>
							</label>
							{canPick && (
								<Button variant="outline" size="sm" onClick={pickFromScreen}>
									Pick
								</Button>
							)}
						</div>
					</div>

					<KeySlider
						label="Strength"
						value={key?.amount ?? DEFAULT_KEY.amount}
						onChange={(value, commit) => patch({ amount: value, enabled: true }, commit)}
					/>
					<KeySlider
						label="Edge softness"
						value={key?.soft ?? DEFAULT_KEY.soft ?? 0.2}
						onChange={(value, commit) => patch({ soft: value, enabled: true }, commit)}
					/>
					<KeySlider
						label="Remove colour spill"
						value={key?.spill ?? DEFAULT_KEY.spill ?? 0.5}
						onChange={(value, commit) => patch({ spill: value, enabled: true }, commit)}
					/>

					{key && (
						<Button variant="outline" size="sm" onClick={remove}>
							Reset chroma key
						</Button>
					)}
				</div>
			</SectionContent>
		</Section>
		</>
	);
}

function KeySlider({
	label,
	value,
	onChange,
}: {
	label: string;
	value: number;
	onChange: (value: number, commit: boolean) => void;
}) {
	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span>{Math.round(value * 100)}</span>
			</div>
			<Slider
				value={[Math.round(value * 100)]}
				min={0}
				max={100}
				step={1}
				aria-label={label}
				onValueChange={([next]) => onChange(next / 100, false)}
				onValueCommit={([next]) => onChange(next / 100, true)}
			/>
		</div>
	);
}
