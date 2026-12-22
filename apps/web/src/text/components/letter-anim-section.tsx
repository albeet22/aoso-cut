// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useEditor } from "@/editor/use-editor";
import { isLoopStyle, LETTER_STYLES, type LetterAnim, type LetterStyle } from "@/text/letters";
import type { TextElement } from "@/timeline";
import { cn } from "@/utils/ui";

/** Text tab: animate the text one letter at a time. */
export function LetterAnimSection({ element, trackId }: { element: TextElement; trackId: string }) {
	const editor = useEditor();
	const anim = element.letterAnim;

	const save = (next: LetterAnim | undefined) =>
		editor.timeline.updateElements({
			updates: [
				{
					trackId,
					elementId: element.id,
					// Letter animation replaces the caption reveal (typewriter, karaoke…).
					patch: next ? { letterAnim: next, textReveal: undefined } : { letterAnim: undefined },
				},
			],
		});

	const pick = (style: LetterStyle | null) => {
		if (!style) save(undefined);
		else save({ style, speed: anim?.speed ?? 1, out: anim?.out ?? false, by: anim?.by });
	};

	const chip = (id: LetterStyle | null, label: string) => {
		const active = (anim?.style ?? null) === id;
		return (
			<button
				key={id ?? "none"}
				type="button"
				aria-pressed={active}
				onClick={() => pick(id)}
				className={cn(
					"rounded-md border px-1 py-1 text-xs",
					active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
				)}
			>
				{label}
			</button>
		);
	};

	return (
		<Section collapsible sectionKey={`${element.id}:letters`}>
			<SectionHeader>
				<SectionTitle>Letter animation</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3" data-letter-anim>
					<p className="text-muted-foreground text-xs">
						Each letter moves on its own. Arabic text moves word by word so the letters stay joined.
					</p>
					<span className="text-muted-foreground text-xs">Entrance</span>
					<div className="grid grid-cols-3 gap-1.5">
						{chip(null, "None")}
						{LETTER_STYLES.filter((s) => !s.loop).map((s) => chip(s.id, s.name))}
					</div>
					<span className="text-muted-foreground text-xs">Loop</span>
					<div className="grid grid-cols-3 gap-1.5">{LETTER_STYLES.filter((s) => s.loop).map((s) => chip(s.id, s.name))}</div>
					{anim && (
						<>
							<div className="flex flex-col gap-1.5">
								<div className="flex items-center justify-between text-xs">
									<span className="text-muted-foreground">Speed</span>
									<span dir="ltr">{`${anim.speed.toFixed(1)}×`}</span>
								</div>
								<Slider
									value={[Math.round(anim.speed * 10)]}
									min={5}
									max={20}
									step={1}
									aria-label="Letter speed"
									onValueChange={([v]) =>
										editor.timeline.previewElements({
											updates: [{ trackId, elementId: element.id, updates: { letterAnim: { ...anim, speed: v / 10 } } }],
										})
									}
									onValueCommit={() => editor.timeline.commitPreview()}
								/>
							</div>
							<label htmlFor={`${element.id}-letters-words`} className="flex items-center justify-between gap-3 text-sm">
								Word by word
								<Switch
									id={`${element.id}-letters-words`}
									checked={anim.by === "word"}
									onCheckedChange={(on) => save({ ...anim, by: on ? "word" : "letter" })}
								/>
							</label>
							{!isLoopStyle(anim.style) && (
								<label htmlFor={`${element.id}-letters-out`} className="flex items-center justify-between gap-3 text-sm">
									Leave the same way at the end
									<Switch
										id={`${element.id}-letters-out`}
										checked={Boolean(anim.out)}
										onCheckedChange={(out) => save({ ...anim, out })}
									/>
								</label>
							)}
						</>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}
