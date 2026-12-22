"use client";

import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TitlesView } from "@/titles/components/titles-view";
import { makeTextStyle, useUserPresets } from "@/user-presets/store";
import { useEditor } from "@/editor/use-editor";
import type { EditorCore } from "@/core";
import { DEFAULTS } from "@/timeline/defaults";
import { buildTextElement } from "@/timeline/element-utils";
import type { TextElement } from "@/timeline";
import type { MediaTime } from "@/wasm";
import { loadFullFont } from "@/fonts/google-fonts";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import { cn } from "@/utils/ui";
import {
	presetStyleParams,
	TEXT_PRESET_GROUPS,
	TEXT_PRESETS,
	type TextPreset,
} from "@/text/presets";
import { TITLES } from "@/titles/definitions";
import { useGlobalSearch } from "@/search/search-store";
import { makeMatcher } from "@/search/catalog";
import { SearchFilterBanner } from "@/search/search-everything";

function selectedTexts(editor: EditorCore) {
	return editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.filter(({ element }) => element.type === "text");
}

export function TextView() {
	const editor = useEditor();
	const selectionKey = useEditor((e) =>
		selectedTexts(e)
			.map(({ element }) => element.id)
			.join("|"),
	);
	const hasSelectedText = selectionKey.length > 0;
	const [mode, setMode] = useState<"styles" | "titles">("styles");
	const query = useGlobalSearch((q) => q.query);
	const searching = query.trim().length > 0;
	const matches = makeMatcher(query);
	const groupTitle = new Map(TEXT_PRESET_GROUPS.map((g) => [g.key as string, g.title]));
	const presetHits = TEXT_PRESETS.filter((p) => matches(p.name, p.sample, groupTitle.get(p.group)));
	const titleHits = TITLES.filter((t) => matches(t.name, t.group));

	const handleAddToTimeline = ({ currentTime }: { currentTime: MediaTime }) => {
		const activeScene = editor.scenes.getActiveScene();
		if (!activeScene) return;

		const element = buildTextElement({
			raw: DEFAULTS.text.element,
			startTime: currentTime,
		});

		editor.timeline.insertElement({
			element,
			placement: { mode: "auto" },
		});
	};

	const applyPreset = async (preset: TextPreset) => {
		const family = String(preset.params.fontFamily ?? "");
		if (family && !SYSTEM_FONTS.has(family)) {
			try {
				await loadFullFont({ family });
			} catch {
				// The text still renders with a fallback font.
			}
		}
		const style = presetStyleParams(preset);
		const targets = selectedTexts(editor);
		if (targets.length > 0) {
			editor.timeline.updateElements({
				updates: targets.map(({ track, element }) => ({
					trackId: track.id,
					elementId: element.id,
					patch: { params: { ...element.params, ...style } } as Partial<TextElement>,
				})),
			});
			toast.success(`${preset.name} style applied`);
			return;
		}
		const element = buildTextElement({
			raw: {
				...DEFAULTS.text.element,
				name: preset.name,
				params: { ...DEFAULTS.text.element.params, ...style, content: preset.sample },
			},
			startTime: editor.playback.getCurrentTime(),
		});
		editor.timeline.insertElement({
			element: {
				...element,
				...(preset.motion ? { motion: preset.motion } : {}),
				...(preset.letterAnim ? { letterAnim: preset.letterAnim } : {}),
			},
			placement: { mode: "auto" },
		});
	};

	return (
		<PanelView title="Text" contentClassName="flex flex-col gap-4 pb-4">
			{searching ? (
				<>
					<SearchFilterBanner count={presetHits.length + titleHits.length} />
					{presetHits.length > 0 && (
						<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
							{presetHits.map((preset) => (
								<PresetCard key={preset.id} preset={preset} onPick={() => void applyPreset(preset)} />
							))}
						</div>
					)}
					{titleHits.length > 0 && <TitlesView only={(t) => titleHits.includes(t)} />}
				</>
			) : (
			<>
			<Tabs value={mode} onValueChange={(v) => setMode(v as "styles" | "titles")} variant="underline">
				<TabsList aria-label="Text type">
					<TabsTrigger value="styles">Styles</TabsTrigger>
					<TabsTrigger value="titles">Titles & intros</TabsTrigger>
				</TabsList>
			</Tabs>
			{mode === "titles" ? (
				<TitlesView />
			) : (
			<>
			<div className="w-28">
				<DraggableItem
				addOnClick
					name="Default text"
					preview={
						<div className="bg-accent flex size-full items-center justify-center rounded">
							<span className="text-xs select-none">Default text</span>
						</div>
					}
					dragData={{
						id: "temp-text-id",
						type: DEFAULTS.text.element.type,
						name: DEFAULTS.text.element.name,
						content: "Default text",
					}}
					aspectRatio={1}
					onAddToTimeline={handleAddToTimeline}
					shouldShowLabel={false}
				/>
			</div>

			<p className="text-muted-foreground text-xs">
				{hasSelectedText
					? "Tap a style to restyle the selected text."
					: "Tap a style to add it. Select a text first to restyle it instead."}
			</p>

			<MyTextStyles onPick={(preset) => void applyPreset(preset)} />

			{TEXT_PRESET_GROUPS.map((group) => {
				const items = TEXT_PRESETS.filter((preset) => preset.group === group.key);
				return (
					<div key={group.key} className="flex flex-col gap-2">
						<p className="text-muted-foreground text-xs">{group.title}</p>
						<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
							{items.map((preset) => (
								<PresetCard key={preset.id} preset={preset} onPick={() => void applyPreset(preset)} />
							))}
						</div>
					</div>
				);
			})}
			</>
			)}
			</>
			)}
		</PanelView>
	);
}

export function PresetCard({ preset, onPick }: { preset: TextPreset; onPick: () => void }) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [fontReady, setFontReady] = useState(false);
	const family = String(preset.params.fontFamily ?? "Arial");
	// Fonts load and previews draw only for cards near the visible area.
	const near = useNearViewport(canvasRef);

	useEffect(() => {
		if (!near) return;
		let cancelled = false;
		if (SYSTEM_FONTS.has(family)) {
			setFontReady(true);
			return;
		}
		loadFullFont({ family })
			.catch(() => {})
			.finally(() => {
				if (!cancelled) setFontReady(true);
			});
		return () => {
			cancelled = true;
		};
	}, [family, near]);

	const style = useMemo(() => presetStyleParams(preset), [preset]);

	// Drawn through the shared queue; kept once its font has arrived.
	useQueuedPreview({
		canvasRef,
		key: `text:${preset.id}:${fontReady ? 1 : 0}`,
		enabled: near,
		cacheable: fontReady,
		draw: (canvas) => drawPresetPreview({ canvas, preset, style }),
	});

	return (
		<button
			type="button"
			onClick={onPick}
			className={cn("flex flex-col gap-1 rounded-md p-1 text-start transition-colors hover:bg-accent")}
			title={preset.name}
		>
			<canvas ref={canvasRef} width={240} height={120} className="aspect-[2/1] w-full rounded-sm" />
			<span className="text-muted-foreground truncate px-0.5 text-[11px]">{shortName(preset)}</span>
		</button>
	);
}

/** The name without the font, which the card already shows. */
function shortName(preset: TextPreset): string {
	const ending = `, ${String(preset.params.fontFamily ?? "")}`;
	return preset.name.endsWith(ending) && ending.length > 2 ? preset.name.slice(0, -ending.length) : preset.name;
}

function drawPresetPreview({
	canvas,
	preset,
	style,
}: {
	canvas: HTMLCanvasElement;
	preset: TextPreset;
	style: Record<string, string | number | boolean>;
}) {
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const { width: w, height: h } = canvas;
	ctx.fillStyle = "#2f2f2d";
	ctx.fillRect(0, 0, w, h);

	const family = String(style.fontFamily ?? "Arial");
	const weight = style.fontWeight === "bold" ? "bold" : "normal";
	const fontStyle = style.fontStyle === "italic" ? "italic" : "normal";
	let size = 40;
	const setFont = () => {
		ctx.font = `${fontStyle} ${weight} ${size}px "${family}", sans-serif`;
	};
	setFont();
	const spacing = Number(style.letterSpacing ?? 0) * (size / 40);
	if ("letterSpacing" in ctx) {
		(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
	}
	// Shrink to fit the card.
	const maxW = w * 0.84;
	while (size > 10 && ctx.measureText(preset.sample).width > maxW) {
		size -= 2;
		setFont();
	}
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	const x = w / 2;
	const y = h / 2 + 2;
	const unit = size / 100;

	if (style["background.enabled"] === true) {
		const tw = ctx.measureText(preset.sample).width;
		const padX = Number(style["background.paddingX"] ?? 20) * (size / 60);
		const padY = Number(style["background.paddingY"] ?? 10) * (size / 60);
		const bw = tw + padX * 2;
		const bh = size * 1.1 + padY * 2;
		const radius = (Math.min(bw, bh) / 2) * (Number(style["background.cornerRadius"] ?? 0) / 100);
		ctx.fillStyle = String(style["background.color"] ?? "#000000");
		ctx.beginPath();
		ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, radius);
		ctx.fill();
	}

	const extrudeDepth = Number(style["extrude.depth"] ?? 0) * unit;
	if (extrudeDepth > 0.5) {
		ctx.save();
		ctx.fillStyle = String(style["extrude.color"] ?? "#7a1fa2");
		const steps = Math.max(1, Math.round(extrudeDepth));
		for (let i = steps; i >= 1; i--) {
			const offset = (i * extrudeDepth) / steps;
			ctx.fillText(preset.sample, x + offset * 0.7, y + offset);
		}
		ctx.restore();
	}
	if (style["glow.enabled"] === true) {
		ctx.save();
		ctx.shadowColor = String(style["glow.color"] ?? "#00e5ff");
		ctx.shadowBlur = Number(style["glow.size"] ?? 25) * unit;
		ctx.fillStyle = String(style["glow.color"] ?? "#00e5ff");
		ctx.fillText(preset.sample, x, y);
		ctx.restore();
	}

	const outlineW = Number(style["stroke.width"] ?? 0) * unit;
	ctx.lineJoin = "round";
	ctx.strokeStyle = String(style["stroke.color"] ?? "#000000");
	ctx.lineWidth = outlineW * 2;
	if (style["shadow.enabled"] === true) {
		ctx.save();
		ctx.shadowColor = String(style["shadow.color"] ?? "#000000");
		ctx.shadowBlur = Number(style["shadow.blur"] ?? 0) * unit;
		ctx.shadowOffsetX = Number(style["shadow.offsetX"] ?? 0) * unit;
		ctx.shadowOffsetY = Number(style["shadow.offsetY"] ?? 0) * unit;
		ctx.fillStyle = String(style.color ?? "#ffffff");
		if (outlineW > 0) ctx.strokeText(preset.sample, x, y);
		else ctx.fillText(preset.sample, x, y);
		ctx.restore();
	} else if (outlineW > 0) {
		ctx.strokeText(preset.sample, x, y);
	}
	let fill: string | CanvasGradient = String(style.color ?? "#ffffff");
	if (style["gradient.enabled"] === true) {
		const tw = ctx.measureText(preset.sample).width;
		const angle = (Number(style["gradient.angle"] ?? 90) * Math.PI) / 180;
		const dx = Math.sin(angle);
		const dy = -Math.cos(angle);
		const half = (Math.abs(tw * dx) + Math.abs(size * dy)) / 2 || 1;
		const gradient = ctx.createLinearGradient(x - dx * half, y - dy * half, x + dx * half, y + dy * half);
		gradient.addColorStop(0, fill);
		gradient.addColorStop(1, String(style["gradient.color"] ?? "#ff4fd8"));
		fill = gradient;
	}
	ctx.fillStyle = fill;
	ctx.fillText(preset.sample, x, y);
}

/** Your saved text styles, and a button to save the selected text's look. */
function MyTextStyles({ onPick }: { onPick: (preset: TextPreset) => void }) {
	const editor = useEditor();
	const styles = useUserPresets((state) => state.textStyles);
	const addTextStyle = useUserPresets((state) => state.addTextStyle);
	const remove = useUserPresets((state) => state.remove);
	const selected = useEditor((e) => {
		const list = selectedTexts(e);
		return list.length === 1 ? list[0].element.id : null;
	});
	if (styles.length === 0 && !selected) return null;
	const save = () => {
		const [target] = selectedTexts(editor);
		if (!target) return;
		addTextStyle(makeTextStyle({ params: target.element.params, motion: target.element.motion }));
		toast.success("Style saved", { description: "It's in My styles in every project." });
	};
	return (
		<div className="flex flex-col gap-2" data-my-styles>
			<div className="flex items-center justify-between gap-2">
				<p className="text-muted-foreground text-xs">My styles</p>
				{selected && (
					<Button size="sm" variant="outline" onClick={save}>
						Save this text's style
					</Button>
				)}
			</div>
			{styles.length > 0 && (
				<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
					{styles.map((preset) => (
						<div key={preset.id} className="group/style relative">
							<PresetCard preset={preset} onPick={() => onPick(preset)} />
							<button
								type="button"
								aria-label={`Remove ${preset.name}`}
								onClick={() => remove(preset.id)}
								className="bg-background/90 hover:text-destructive absolute top-1 right-1 hidden rounded px-1 text-xs group-hover/style:block"
							>
								×
							</button>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
