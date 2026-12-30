// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { FontPicker } from "@/components/ui/font-picker";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useEditor } from "@/editor/use-editor";
import { presetsOfKind } from "@/motion/definitions";
import { isLoopStyle, LETTER_STYLES } from "@/text/letters";
import { TEXT_PRESET_GROUPS, TEXT_PRESETS, type TextPresetGroup } from "@/text/presets";
import { DEFAULT_KARAOKE_COLOR, TEXT_REVEAL_PRESETS } from "@/text/reveal";
import { PresetCard } from "@/text/components/assets-view";
import { cn } from "@/utils/ui";
import { applyCaptionStyle, type CaptionStyle, getCaptionTargets, useCaptionStyle } from "../caption-style";

type Tab = "font" | "styles" | "animation";

/** Captions panel: font, text style and animation for all captions at once. */
export function CaptionStyleSection() {
	const editor = useEditor();
	const { style, set, reset } = useCaptionStyle();
	const [tab, setTab] = useState<Tab>("font");
	const [group, setGroup] = useState<TextPresetGroup>("lyrics");
	const count = useEditor((e) => getCaptionTargets(e).length);
	const first = useEditor((e) => getCaptionTargets(e)[0]?.element);

	/** Remembers the change and applies just that change to the captions. */
	const change = async (patch: Partial<CaptionStyle>, quiet = false) => {
		set(patch);
		const targets = getCaptionTargets(editor);
		const applied = await applyCaptionStyle(editor, targets, patch);
		if (!quiet) {
			if (applied > 0) toast.success(`Applied to ${applied} captions`, { duration: 1500 });
			else toast.info("Saved for your next captions");
		}
	};

	// Colour pickers apply as you pick (phones may never "blur" them), but only
	// once the colour settles, so one pick is one step to undo.
	const colourTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pickLater = (patch: Partial<CaptionStyle>) => {
		set(patch);
		if (colourTimer.current) clearTimeout(colourTimer.current);
		colourTimer.current = setTimeout(() => void change(patch, true), 300);
	};

	const fontFamily = style.fontFamily ?? String(first?.params.fontFamily ?? "Arial");
	const fontSize = style.fontSize ?? Number(first?.params.fontSize ?? 5);
	const color = style.color ?? String(first?.params.color ?? "#ffffff");

	return (
		<div className="flex flex-col gap-4 border-t pt-5" data-caption-style>
			<div className="flex items-start justify-between gap-2">
				<div className="flex flex-col gap-0.5">
					<span className="text-sm font-semibold">Caption style</span>
					<span className="text-muted-foreground text-xs">
						{count > 0
							? "Changes all captions (or the selected ones). New captions use it too."
							: "Choose a look now: your next captions will use it."}
					</span>
				</div>
				<button
					type="button"
					className="text-muted-foreground reach shrink-0 text-xs underline"
					onClick={() => {
						reset();
						toast.info("Caption style reset for new captions");
					}}
				>
					Reset
				</button>
			</div>

			<div className="flex gap-6 border-b" role="tablist">
				{(
					[
						["font", "Font"],
						["styles", "Styles"],
						["animation", "Animation"],
					] as Array<[Tab, string]>
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						role="tab"
						aria-selected={tab === id}
						onClick={() => setTab(id)}
						className={cn("-mb-px border-b-2 py-2 text-sm", tab === id ? "border-foreground font-semibold" : "text-muted-foreground hover:text-foreground border-transparent")}
					>
						{label}
					</button>
				))}
			</div>

			{tab === "font" && (
				<div className="flex flex-col gap-3" data-caption-font>
					<div className="flex flex-col gap-1.5">
						<span className="text-muted-foreground text-xs">Font</span>
						<FontPicker key={fontFamily} defaultValue={fontFamily} onValueChange={(family) => void change({ fontFamily: family })} className="w-full" />
					</div>
					<div className="flex flex-col gap-1.5">
						<span className="text-muted-foreground flex justify-between text-xs">
							<span>Size</span>
							<span dir="ltr">{fontSize.toFixed(1)}</span>
						</span>
						<div dir="ltr">
							<Slider
								value={[fontSize]}
								min={2}
								max={16}
								step={0.5}
								aria-label="Caption size"
								onValueChange={([v]) => set({ fontSize: v })}
								onValueCommit={([v]) => void change({ fontSize: v }, true)}
							/>
						</div>
					</div>
					<label className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
						Text colour
						<input
							type="color"
							value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#ffffff"}
							onChange={(e) => pickLater({ color: e.target.value })}
							className="h-7 w-12 cursor-pointer rounded border"
							aria-label="Text colour"
						/>
					</label>
				</div>
			)}

			{tab === "styles" && (
				<div className="flex flex-col gap-2" data-caption-styles>
					<div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
						{TEXT_PRESET_GROUPS.map((g) => (
							<Chip key={g.key} active={group === g.key} onClick={() => setGroup(g.key)}>
								{g.title}
							</Chip>
						))}
					</div>
					<span className="text-muted-foreground text-xs">Keeps each caption's words, size and place.</span>
					<div className="grid max-h-72 gap-2 overflow-y-auto" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
						{TEXT_PRESETS.filter((preset) => preset.group === group).map((preset) => (
							<PresetCard key={preset.id} preset={preset} onPick={() =>
								void change({
									presetId: preset.id,
									color: undefined,
									fontFamily: undefined,
									// A style with its own animation (the Lyrics styles) brings it along.
									...(preset.letterAnim ? { letters: preset.letterAnim, reveal: null } : {}),
								})
							} />
						))}
					</div>
				</div>
			)}

			{tab === "animation" && (
				<div className="flex flex-col gap-3" data-caption-animation>
					<ChipRow
						label="Entrance"
						value={style.motionIn ?? null}
						options={presetsOfKind("in").map((p) => ({ id: p.id, label: p.name }))}
						onPick={(id) => void change({ motionIn: id })}
					/>
					<ChipRow
						label="Exit"
						value={style.motionOut ?? null}
						options={presetsOfKind("out").map((p) => ({ id: p.id, label: p.name }))}
						onPick={(id) => void change({ motionOut: id })}
					/>
					<ChipRow
						label="Loop"
						value={style.motionLoop ?? null}
						options={presetsOfKind("loop").map((p) => ({ id: p.id, label: p.name }))}
						onPick={(id) => void change({ motionLoop: id })}
					/>
					<ChipRow
						label="Word by word"
						value={style.letters ? null : (style.reveal?.type ?? null)}
						options={TEXT_REVEAL_PRESETS.map((p) => ({ id: p.type, label: p.name }))}
						onPick={(id) =>
							void change({
								reveal: id ? { type: id as NonNullable<CaptionStyle["reveal"]>["type"], ...(id === "karaoke" ? { color: style.reveal?.color ?? DEFAULT_KARAOKE_COLOR } : {}) } : null,
								letters: null,
							})
						}
					/>
					{style.reveal?.type === "karaoke" && !style.letters && (
						<label className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
							Karaoke colour
							<input
								type="color"
								value={style.reveal.color ?? DEFAULT_KARAOKE_COLOR}
								onChange={(e) => pickLater({ reveal: { type: "karaoke", color: e.target.value } })}
								className="h-7 w-12 cursor-pointer rounded border"
								aria-label="Karaoke colour"
							/>
						</label>
					)}
					<ChipRow
						label="Letters & words"
						value={style.letters?.style ?? null}
						options={LETTER_STYLES.map((s) => ({ id: s.id, label: s.name }))}
						onPick={(id) =>
							void change({
								letters: id
									? {
											style: id as (typeof LETTER_STYLES)[number]["id"],
											speed: style.letters?.speed ?? 1,
											out: style.letters?.out ?? true,
											by: style.letters?.by ?? "word",
										}
									: null,
								...(id ? { reveal: null } : {}),
							})
						}
					/>
					{style.letters && (
						<div className="flex flex-col gap-2 border-s-2 ps-3" data-caption-letter-options>
							<label className="flex items-center justify-between gap-2 text-xs">
								Word by word
								<Switch
									checked={style.letters.by === "word"}
									onCheckedChange={(on) => style.letters && void change({ letters: { ...style.letters, by: on ? "word" : "letter" } }, true)}
								/>
							</label>
							{!isLoopStyle(style.letters.style) && (
								<label className="flex items-center justify-between gap-2 text-xs">
									Words leave the same way
									<Switch
										checked={Boolean(style.letters.out)}
										onCheckedChange={(out) => style.letters && void change({ letters: { ...style.letters, out } }, true)}
									/>
								</label>
							)}
							<span className="text-muted-foreground flex justify-between text-xs">
								<span>Speed</span>
								<span dir="ltr">{`${style.letters.speed.toFixed(1)}×`}</span>
							</span>
							<div dir="ltr">
								<Slider
									value={[Math.round(style.letters.speed * 10)]}
									min={5}
									max={20}
									step={1}
									aria-label="Animation speed"
									onValueChange={([v]) => style.letters && set({ letters: { ...style.letters, speed: v / 10 } })}
									onValueCommit={([v]) => style.letters && void change({ letters: { ...style.letters, speed: v / 10 } }, true)}
								/>
							</div>
						</div>
					)}
				</div>
			)}
		</div>
	);
}

function ChipRow({
	label,
	value,
	options,
	onPick,
}: {
	label: string;
	value: string | null;
	options: Array<{ id: string; label: string }>;
	onPick: (id: string | null) => void;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<span className="text-muted-foreground text-xs">{label}</span>
			<div className="flex flex-wrap gap-1.5">
				<Chip active={value === null} onClick={() => onPick(null)}>
					None
				</Chip>
				{options.map((option) => (
					<Chip key={option.id} active={value === option.id} onClick={() => onPick(option.id)}>
						{option.label}
					</Chip>
				))}
			</div>
		</div>
	);
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"shrink-0 rounded-md border border-transparent px-3 py-1.5 text-xs",
				active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
			)}
		>
			{children}
		</button>
	);
}
