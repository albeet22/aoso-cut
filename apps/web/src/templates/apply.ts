// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Turns a template plan into clips on the timeline (one undo step). */
import type { EditorCore } from "@/core";
import { BatchCommand, InsertElementCommand, UpdateProjectSettingsCommand } from "@/commands";
import type { Command } from "@/commands/base-command";
import type { MediaAsset } from "@/media/types";
import { processMediaAssets } from "@/media/processing";
import { buildElementFromMedia, buildTextElement } from "@/timeline/element-utils";
import type { CreateTimelineElement } from "@/timeline";
import { DEFAULTS } from "@/timeline/defaults";
import { loadFullFont } from "@/fonts/google-fonts";
import { encodeWav } from "@/audio-effects/voiceover";
import { renderSfx } from "@/sfx/library";
import { SFX_RATE } from "@/sfx/synth";
import { mediaTimeFromSeconds, TICKS_PER_SECOND } from "@/wasm";
import type { ProjectTemplate, TemplateClip, TemplateGlass, TemplateOptions, TemplateTextMask } from "./definitions";
import { steadyScale } from "@/motion/steady";
import { maskFontSize, templatePreset, templateTextParams } from "./text";
import { buildDefaultMaskInstance } from "@/masks";
import type { Mask } from "@/masks/types";
import { buildGraphicElement } from "@/timeline/element-utils";
import { FONT_SIZE_SCALE_REFERENCE, MAX_FONT_SIZE } from "@/text/typography";

const randomId = () => Math.random().toString(36).slice(2, 10);

interface Placed {
	asset: MediaAsset;
	start: number;
	seconds: number;
	scale: number;
	box: { width: number; height: number };
	motion?: TemplateClip["motion"];
}

/** The clip's own box on the canvas once it covers the canvas (masks are measured in it). */
export function elementBox(
	canvas: { width: number; height: number },
	source: { width?: number; height?: number },
): { width: number; height: number } {
	const w = source.width || canvas.width;
	const h = source.height || canvas.height;
	const cover = Math.max(canvas.width / w, canvas.height / h);
	return { width: w * cover, height: h * cover };
}

/** "Video through letters": a text mask sized against the canvas. */
export function textMaskFor(
	spec: TemplateTextMask,
	canvas: { width: number; height: number },
	box: { width: number; height: number },
	size = spec.size,
): Mask {
	const mask = buildDefaultMaskInstance({ maskType: "text", elementSize: box }) as Extract<Mask, { type: "text" }>;
	return {
		...mask,
		params: {
			...mask.params,
			content: spec.content,
			fontFamily: spec.fontFamily,
			fontWeight: spec.fontWeight ?? "bold",
			// Text sizes count 90 as the full height (text/typography.ts).
			fontSize: Math.min(MAX_FONT_SIZE, size * FONT_SIZE_SCALE_REFERENCE * (canvas.height / box.height)),
			strokeColor: spec.outline ?? "#ffffff",
			strokeWidth: spec.outline ? 2 : 0,
			letterSpacing: 0,
		},
	};
}

/** The blurred copy is cut to the glass panel: a rectangle mask in the clip's own box. */
export function glassMaskFor(
	glass: TemplateGlass,
	canvas: { width: number; height: number },
	box: { width: number; height: number },
): Mask {
	const mask = buildDefaultMaskInstance({ maskType: "rectangle", elementSize: box }) as Extract<Mask, { type: "rectangle" }>;
	return {
		...mask,
		params: {
			...mask.params,
			centerX: ((glass.x - 0.5) * canvas.width) / box.width,
			centerY: ((glass.y - 0.5) * canvas.height) / box.height,
			width: (glass.width * canvas.width) / box.width,
			height: (glass.height * canvas.height) / box.height,
			rotation: 0,
			scale: 1,
			feather: 0,
		},
	};
}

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
	options,
}: {
	editor: EditorCore;
	template: ProjectTemplate;
	media: MediaAsset[];
	options: TemplateOptions;
}): Promise<{ seconds: number }> {
	const visual = media.filter((asset) => asset.type === "image" || asset.type === "video");
	if (visual.length === 0) throw new Error("Choose at least one photo or video");
	const project = editor.project.getActive();
	const plan = template.build(visual.length, options);

	const canvas = plan.canvas;
	// First in the batch, so that one undo takes the frame back too, and the
	// first picture doesn't change it to its own shape.
	const settings = new UpdateProjectSettingsCommand({
		canvasSize: canvas,
		canvasSizeMode: "preset",
		canvasChosen: true,
		...(plan.background && { background: { type: "color" as const, color: plan.background } }),
	});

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
	const presets = plan.texts.map((text) => templatePreset(text.preset));
	const maskFonts = plan.clips.map((clip) => clip.textMask?.fontFamily ?? "");
	await Promise.all(
		[...new Set([...presets.map((p) => String(p?.params.fontFamily ?? "")), ...maskFonts].filter(Boolean))].map((family) =>
			loadFullFont({ family }).catch(() => undefined),
		),
	);

	const commands: Command[] = [];
	const placed: Placed[] = [];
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
		const loop = clip.motion?.loop;
		const scale = coverScale(canvas, asset) * steadyScale({ type: loop?.type, speed: loop?.speed, ...canvas });
		const box = elementBox(canvas, asset);
		const element = {
			...built,
			params: { ...built.params, "transform.scaleX": scale, "transform.scaleY": scale },
			...(clip.transition && { transitionIn: clip.transition }),
			...(clip.motion && { motion: clip.motion }),
			...(clip.fx && { videoFx: clip.fx.map((f) => ({ ...f, id: randomId() })) }),
			...(clip.textMask && { masks: [textMaskFor(clip.textMask, canvas, box, maskFontSize(clip.textMask, canvas))] }),
		} as CreateTimelineElement;
		commands.push(new InsertElementCommand({ element, placement: { mode: "explicit", trackId: mainTrack.id } }));
		placed.push({ asset, start: t, seconds, scale, box, motion: clip.motion });
		t += seconds;
	}
	const actual = t - base;
	// Short videos make the template shorter; texts and sounds follow.
	const stretch = planned > 0 ? actual / planned : 1;

	const textCommands: Command[] = [];
	plan.texts.forEach((text, index) => {
		const preset = presets[index];
		const element = buildTextElement({
			raw: {
				...DEFAULTS.text.element,
				name: text.content,
				duration: mediaTimeFromSeconds({ seconds: Math.max(0.3, text.seconds * stretch) }),
				params: templateTextParams(text, canvas),
			},
			startTime: mediaTimeFromSeconds({ seconds: base + text.start * stretch }),
		});
		const motion = text.motion ?? preset?.motion;
		textCommands.push(
			new InsertElementCommand({
				element: motion ? ({ ...element, motion } as CreateTimelineElement) : element,
				placement: { mode: "auto" },
			}),
		);
	});

	// Frosted glass: over each clip under a panel, a blurred copy cut to the
	// panel's shape, then the see-through card on top (texts come after, above).
	for (const glass of plan.glass ?? []) {
		const from = base + glass.start * stretch;
		const to = from + glass.seconds * stretch;
		for (const clip of placed) {
			const start = Math.max(from, clip.start);
			const end = Math.min(to, clip.start + clip.seconds);
			if (end - start < 0.05) continue;
			const copy = buildElementFromMedia({
				mediaId: clip.asset.id,
				mediaType: clip.asset.type,
				name: `${clip.asset.name} (glass)`,
				duration: mediaTimeFromSeconds({ seconds: end - start }),
				startTime: mediaTimeFromSeconds({ seconds: start }),
			});
			const offset = mediaTimeFromSeconds({ seconds: start - clip.start });
			const element = {
				...copy,
				...(clip.asset.type === "video" && {
					trimStart: offset,
					sourceDuration: mediaTimeFromSeconds({ seconds: Math.max(clip.asset.duration ?? 0, start - clip.start + end - start) }),
				}),
				params: { ...copy.params, "transform.scaleX": clip.scale, "transform.scaleY": clip.scale },
				...(clip.motion && { motion: { loop: clip.motion.loop } }),
				effects: [{ id: randomId(), type: "blur", enabled: true, params: { intensity: glass.blur } }],
				masks: [glassMaskFor(glass, canvas, clip.box)],
				...(clip.asset.type === "video" && { isSourceAudioEnabled: false }),
			} as CreateTimelineElement;
			commands.push(new InsertElementCommand({ element, placement: { mode: "auto" } }));
		}
		const side = Math.min(canvas.width, canvas.height);
		const card = buildGraphicElement({
			definitionId: "rectangle",
			name: "Glass card",
			startTime: mediaTimeFromSeconds({ seconds: from }),
			params: {
				fill: glass.tint,
				stroke: glass.border ?? "#ffffff00",
				strokeWidth: glass.border ? 3 : 0,
				strokeAlign: "inside",
				cornerRadius: glass.radius,
				"transform.scaleX": (glass.width * canvas.width) / side,
				"transform.scaleY": (glass.height * canvas.height) / side,
				"transform.positionX": Math.round((glass.x - 0.5) * canvas.width),
				"transform.positionY": Math.round((glass.y - 0.5) * canvas.height),
			},
		});
		commands.push(
			new InsertElementCommand({
				element: { ...card, duration: mediaTimeFromSeconds({ seconds: to - from }) } as CreateTimelineElement,
				placement: { mode: "auto" },
			}),
		);
	}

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

	// Texts last, so they sit above glass cards.
	const batch = new BatchCommand([settings, ...commands, ...textCommands]);
	batch.label = `Template: ${template.name}`;
	editor.command.execute({ command: batch });
	editor.playback.seek({ time: mediaTimeFromSeconds({ seconds: base }) });
	return { seconds: actual };
}
