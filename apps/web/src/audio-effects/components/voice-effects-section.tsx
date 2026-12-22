// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEditor } from "@/editor/use-editor";
import type { AudioElement, VideoElement } from "@/timeline";
import { Slider } from "@/components/ui/slider";
import {
	Section,
	SectionContent,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { cn } from "@/utils/ui";
import {
	DEFAULT_VOICE_AMOUNT,
	VOICE_EFFECT_PRESETS,
	type VoiceEffect,
	type VoiceEffectType,
} from "@/audio-effects/voice-effects";

/** Voice changer, echo, reverb and noise reduction for a clip's sound. */
export function VoiceEffectsSection({
	element,
	trackId,
}: {
	element: AudioElement | VideoElement;
	trackId: string;
}) {
	const editor = useEditor();
	const current = element.voiceEffect;

	const save = (next: VoiceEffect | undefined, live = false) => {
		const update = { voiceEffect: next };
		if (live) {
			editor.timeline.previewElements({
				updates: [{ trackId, elementId: element.id, updates: update }],
			});
			return;
		}
		if (editor.timeline.isPreviewActive()) {
			editor.timeline.previewElements({
				updates: [{ trackId, elementId: element.id, updates: update }],
			});
			editor.timeline.commitPreview();
			return;
		}
		editor.timeline.updateElements({
			updates: [{ trackId, elementId: element.id, patch: update }],
		});
	};

	const pick = (type: VoiceEffectType | null) => {
		if (type === null || current?.type === type) {
			save(undefined);
			return;
		}
		save({ type, amount: current?.amount ?? DEFAULT_VOICE_AMOUNT });
	};

	return (
		<Section collapsible sectionKey={`${element.id}:voice`}>
			<SectionHeader>
				<SectionTitle>Voice effects</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					<div className="grid grid-cols-3 gap-1.5">
						<EffectButton active={!current} label="None" hint="Original" onClick={() => pick(null)} />
						{VOICE_EFFECT_PRESETS.map((preset) => (
							<EffectButton
								key={preset.type}
								active={current?.type === preset.type}
								label={preset.name}
								hint={preset.hint}
								onClick={() => pick(preset.type)}
							/>
						))}
					</div>
					{current && (
						<div className="flex flex-col gap-2">
							<div className="flex items-center justify-between text-xs">
								<span className="text-muted-foreground">Strength</span>
								<span>{Math.round(current.amount * 100)}</span>
							</div>
							<Slider
								value={[Math.round(current.amount * 100)]}
								min={5}
								max={100}
								step={1}
								aria-label="Strength"
								onValueChange={([value]) => save({ ...current, amount: value / 100 }, true)}
								onValueCommit={([value]) => save({ ...current, amount: value / 100 })}
							/>
							<p className="text-muted-foreground text-xs">
								Plays in the preview and is included in the export.
							</p>
						</div>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}

function EffectButton({
	active,
	label,
	hint,
	onClick,
}: {
	active: boolean;
	label: string;
	hint: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			title={hint}
			className={cn(
				"flex flex-col items-start rounded-md border px-2 py-1.5 text-start transition-colors",
				active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
			)}
		>
			<span className="text-xs font-medium">{label}</span>
			<span className="text-[0.6875rem] font-normal opacity-65">{hint}</span>
		</button>
	);
}
