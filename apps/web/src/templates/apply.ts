// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Turns a template plan into clips on the timeline (one undo step). */
import type { EditorCore } from "@/core";
import { BatchCommand, InsertElementCommand } from "@/commands";
import type { Command } from "@/commands/base-command";
import type { MediaAsset } from "@/media/types";
import { processMediaAssets } from "@/media/processing";
import { buildElementFromMedia, buildTextElement } from "@/timeline/element-utils";
import type { CreateTimelineElement } from "@/timeline";
import { DEFAULTS } from "@/timeline/defaults";
import { TEXT_PRESETS, presetStyleParams } from "@/text/presets";
import { loadFullFont } from "@/fonts/google-fonts";
import { encodeWav } from "@/audio-effects/voiceover";
import { renderSfx } from "@/sfx/library";
import { SFX_RATE } from "@/sfx/synth";
import { mediaTimeFromSeconds, TICKS_PER_SECOND } from "@/wasm";
import type { ProjectTemplate } from "./definitions";

const randomId = () => Math.random().toString(36).slice(2, 10);

/** Scale that makes a picture fill the whole canvas (the default only fits it). */
export function coverScale(
	canvas: { width: number; height: number },
	source: { width?: number; height?: number },
): number {
	const w = source.width || canvas.width;
	const h = source.height || canvas.height;
	const contain = Math.min(canvas.width / w, canvas.height / h);
	const cover = Math.max(canvas.width / w, canvas.height / h);
	return cover / contain;
}

export async function applyTemplate({
	editor,
	template,
	media,
}: {
	editor: EditorCore;
	template: ProjectTemplate;
	media: MediaAsset[];
}): Promise<{ seconds: number }> {
	const visual = media.filter((asset) => asset.type === "image" || asset.type === "video");
	if (visual.length === 0) throw new Error("Choose at least one photo or video");
	const plan = template.build(visual.length);

	const project = editor.project.getActive();
	const canvas = plan.canvas;
	if (project.settings.canvasSize.width !== canvas.width || project.settings.canvasSize.height !== canvas.height) {
		await editor.project.updateSettings({ settings: { canvasSize: canvas, canvasSizeMode: "preset" } });
	}

	const scene = editor.scenes.getActiveScene();
	const mainTrack = scene.tracks.main;
	const base =
		mainTrack.elements.reduce((end, element) => Math.max(end, element.startTime + element.duration), 0) /
		TICKS_PER_SECOND;

	// Built-in sounds become media files in the project, so they are saved with it.
	const soundAssets = new Map<string, MediaAsset>();
	for (const id of new Set(plan.sounds.map((s) => s.id))) {
		const channels = renderSfx(id);
		if (!channels) continue;
		const seconds = channels[0].length / SFX_RATE;
		const file = new File([encodeWav(channels, SFX_RATE)], `${id}.wav`, { type: "audio/wav" });
		const [processed] = await processMediaAssets({ files: [file] });
		if (!processed) continue;
		const asset = await editor.media.addMediaAsset({
			projectId: project.metadata.id,
			asset: { ...processed, duration: processed.duration ?? seconds },
		});
		if (asset) soundAssets.set(id, asset);
	}

	// Fonts first, so texts measure correctly when they appear.
	const presets = plan.texts.map((text) => TEXT_PRESETS.find((p) => p.id === text.preset) ?? null);
	await Promise.all(
		[...new Set(presets.map((p) => String(p?.params.fontFamily ?? "")).filter(Boolean))].map((family) =>
			loadFullFont({ family }).catch(() => undefined),
		),
	);

	const commands: Command[] = [];
	let t = base;
	const planned = plan.clips.reduce((sum, clip) => sum + clip.seconds, 0);
	for (const clip of plan.clips) {
		const asset = visual[clip.media % visual.length];
		const available = asset.type === "video" ? (asset.duration ?? clip.seconds) : clip.seconds;
		const seconds = Math.max(0.3, Math.min(clip.seconds, available));
		const built = buildElementFromMedia({
			mediaId: asset.id,
			mediaType: asset.type,
			name: asset.name,
			duration: mediaTimeFromSeconds({ seconds }),
			startTime: mediaTimeFromSeconds({ seconds: t }),
		});
		const scale = coverScale(canvas, asset);
		const element = {
			...built,
			params: { ...built.params, "transform.scaleX": scale, "transform.scaleY": scale },
			...(clip.transition && { transitionIn: clip.transition }),
			...(clip.motion && { motion: clip.motion }),
			...(clip.fx && { videoFx: clip.fx.map((f) => ({ ...f, id: randomId() })) }),
		} as CreateTimelineElement;
		commands.push(new InsertElementCommand({ element, placement: { mode: "explicit", trackId: mainTrack.id } }));
		t += seconds;
	}
	const actual = t - base;
	// Short videos make the template shorter; texts and sounds follow.
	const stretch = planned > 0 ? actual / planned : 1;

	plan.texts.forEach((text, index) => {
		const preset = presets[index];
		const style = preset ? presetStyleParams(preset) : {};
		const y = ((text.y ?? 0.5) - 0.5) * canvas.height;
		const element = buildTextElement({
			raw: {
				...DEFAULTS.text.element,
				name: text.content,
				duration: mediaTimeFromSeconds({ seconds: Math.max(0.3, text.seconds * stretch) }),
				params: {
					...DEFAULTS.text.element.params,
					...style,
					content: text.content,
					// Preset sizes are tuned for 1080p-tall canvases.
					"transform.positionY": Math.round(y),
				},
			},
			startTime: mediaTimeFromSeconds({ seconds: base + text.start * stretch }),
		});
		const motion = text.motion ?? preset?.motion;
		commands.push(
			new InsertElementCommand({
				element: motion ? ({ ...element, motion } as CreateTimelineElement) : element,
				placement: { mode: "auto" },
			}),
		);
	});

	for (const sound of plan.sounds) {
		const asset = soundAssets.get(sound.id);
		if (!asset) continue;
		const start = base + sound.start * stretch;
		if (start >= base + actual) continue;
		commands.push(
			new InsertElementCommand({
				element: buildElementFromMedia({
					mediaId: asset.id,
					mediaType: "audio",
					name: asset.name.replace(/\.wav$/, ""),
					duration: mediaTimeFromSeconds({ seconds: asset.duration ?? 1 }),
					startTime: mediaTimeFromSeconds({ seconds: start }),
				}),
				placement: { mode: "auto", trackType: "audio" },
			}),
		);
	}

	editor.command.execute({ command: new BatchCommand(commands) });
	editor.playback.seek({ time: mediaTimeFromSeconds({ seconds: base }) });
	return { seconds: actual };
}
