// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Builds a photo slideshow on the timeline from a plan (one undo step). */
import { upsertPathKeyframe } from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import { BatchCommand, InsertElementCommand, UpdateProjectSettingsCommand } from "@/commands";
import type { Command } from "@/commands/base-command";
import type { EditorCore } from "@/core";
import { encodeWav } from "@/audio-effects/voiceover";
import { loadFullFont } from "@/fonts/google-fonts";
import { processMediaAssets } from "@/media/processing";
import type { MediaAsset } from "@/media/types";
import { generateMusic, MUSIC_MOODS, MUSIC_RATE, type MusicMood } from "@/music/generator";
import { fitTextParams } from "@/text/fit";
import { TEXT_PRESETS, presetStyleParams } from "@/text/presets";
import type { CreateTimelineElement, TimelineElement } from "@/timeline";
import { resolveAnimationTarget } from "@/timeline/animation-targets";
import { DEFAULTS } from "@/timeline/defaults";
import { buildElementFromMedia, buildTextElement } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import { planSlideshow, poseTransform, type SlideMotion } from "./plan";

export interface SlideshowRequest {
	photos: MediaAsset[];
	canvas: { width: number; height: number };
	seconds: number;
	motion: SlideMotion;
	transition: string;
	mood: MusicMood | null;
	title: string;
	ending: string;
}

const TRANSITION_SECONDS = 0.6;
const TITLE_PRESET = "cinematic";

function keyframed(
	element: CreateTimelineElement,
	keys: Array<{ path: string; time: number; value: number }>,
): ElementAnimations | undefined {
	let animations: ElementAnimations | undefined;
	const probe = { ...element, id: "slideshow" } as TimelineElement;
	for (const key of keys) {
		const target = resolveAnimationTarget({ element: probe, path: key.path });
		if (!target) continue;
		animations = upsertPathKeyframe({
			animations,
			propertyPath: key.path,
			time: Math.round(key.time) as MediaTime,
			value: key.value,
			interpolation: "linear",
			channelLayout: target.channelLayout,
			coerceValue: target.coerceValue,
		});
	}
	return animations;
}

export async function buildSlideshow(editor: EditorCore, request: SlideshowRequest): Promise<{ seconds: number }> {
	const photos = request.photos.filter((asset) => asset.type === "image");
	if (photos.length === 0) throw new Error("Choose at least one photo");
	const project = editor.project.getActive();
	const { canvas } = request;
	const bpm = request.mood ? (MUSIC_MOODS.find((m) => m.id === request.mood)?.bpm ?? null) : null;
	const plan = planSlideshow({
		count: photos.length,
		seconds: request.seconds,
		bpm,
		motion: request.motion,
		transition: request.transition,
		transitionSeconds: TRANSITION_SECONDS,
	});
	const total = plan.reduce((sum, slide) => sum + slide.seconds, 0);

	const mainTrack = editor.scenes.getActiveScene().tracks.main;
	const base =
		mainTrack.elements.reduce((end, element) => Math.max(end, element.startTime + element.duration), 0) /
		TICKS_PER_SECOND;

	const commands: Command[] = [];
	plan.forEach((slide, i) => {
		const photo = photos[i];
		const source = { width: photo.width || canvas.width, height: photo.height || canvas.height };
		const built = buildElementFromMedia({
			mediaId: photo.id,
			mediaType: "image",
			name: photo.name,
			duration: mediaTimeFromSeconds({ seconds: slide.seconds }),
			startTime: mediaTimeFromSeconds({ seconds: base + slide.start }),
		});
		const from = poseTransform(slide.from, canvas, source);
		const to = poseTransform(slide.to, canvas, source);
		const params = {
			...built.params,
			"transform.scaleX": from.scale,
			"transform.scaleY": from.scale,
			"transform.positionX": from.x,
			"transform.positionY": from.y,
		};
		const element = { ...built, params } as CreateTimelineElement;
		const moving = from.scale !== to.scale || from.x !== to.x || from.y !== to.y;
		const end = slide.seconds * TICKS_PER_SECOND;
		const animations = moving
			? keyframed(element, [
					{ path: "transform.scaleX", time: 0, value: from.scale },
					{ path: "transform.scaleX", time: end, value: to.scale },
					{ path: "transform.scaleY", time: 0, value: from.scale },
					{ path: "transform.scaleY", time: end, value: to.scale },
					{ path: "transform.positionX", time: 0, value: from.x },
					{ path: "transform.positionX", time: end, value: to.x },
					{ path: "transform.positionY", time: 0, value: from.y },
					{ path: "transform.positionY", time: end, value: to.y },
				])
			: undefined;
		commands.push(
			new InsertElementCommand({
				element: {
					...element,
					...(animations && { animations }),
					...(slide.transition && { transitionIn: slide.transition }),
				} as CreateTimelineElement,
				placement: { mode: "explicit", trackId: mainTrack.id },
			}),
		);
	});

	const preset = TEXT_PRESETS.find((p) => p.id === TITLE_PRESET) ?? TEXT_PRESETS[0];
	const texts = [
		{ content: request.title.trim(), start: 0, seconds: Math.min(3, total) },
		{ content: request.ending.trim(), start: Math.max(0, total - Math.min(3, plan.at(-1)?.seconds ?? 3)), seconds: Math.min(3, total) },
	].filter((t) => t.content);
	if (texts.length > 0 && preset) {
		await loadFullFont({ family: String(preset.params.fontFamily ?? "") }).catch(() => undefined);
		for (const text of texts) {
			const element = buildTextElement({
				raw: {
					...DEFAULTS.text.element,
					name: text.content,
					duration: mediaTimeFromSeconds({ seconds: text.seconds }),
					params: fitTextParams({
						params: { ...DEFAULTS.text.element.params, ...presetStyleParams(preset), content: text.content },
						canvas: request.canvas,
					}),
				},
				startTime: mediaTimeFromSeconds({ seconds: base + text.start }),
			});
			const motion = preset.motion ?? { in: { type: "in-fade", duration: 0.6 }, out: { type: "out-fade", duration: 0.6 } };
			commands.push(
				new InsertElementCommand({
					element: { ...element, motion } as CreateTimelineElement,
					placement: { mode: "auto" },
				}),
			);
		}
	}

	if (request.mood) {
		const mood = MUSIC_MOODS.find((m) => m.id === request.mood);
		const seed = 1 + Math.floor(Math.random() * 999);
		const channels = generateMusic({ mood: request.mood, seconds: total, seed });
		const name = `${mood?.name ?? "Music"} ${seed}`;
		const file = new File([encodeWav(channels, MUSIC_RATE)], `${name}.wav`, { type: "audio/wav" });
		const [processed] = await processMediaAssets({ files: [file] });
		const asset = processed
			? await editor.media.addMediaAsset({
					projectId: project.metadata.id,
					asset: { ...processed, duration: processed.duration ?? total },
				})
			: null;
		if (asset) {
			commands.push(
				new InsertElementCommand({
					element: buildElementFromMedia({
						mediaId: asset.id,
						mediaType: "audio",
						name,
						duration: mediaTimeFromSeconds({ seconds: total }),
						startTime: mediaTimeFromSeconds({ seconds: base }),
					}),
					placement: { mode: "auto", trackType: "audio" },
				}),
			);
		}
	}

	// The frame first: one undo takes it back too, and the first photo doesn't set its own.
	const batch = new BatchCommand([new UpdateProjectSettingsCommand({ canvasSize: canvas, canvasSizeMode: "preset", canvasChosen: true }), ...commands]);
	batch.label = "Slideshow";
	editor.command.execute({ command: batch });
	editor.playback.seek({ time: mediaTimeFromSeconds({ seconds: base }) });
	return { seconds: total };
}
