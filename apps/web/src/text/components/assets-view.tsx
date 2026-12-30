"use client";

import { getLanguage } from "@/i18n/language";
import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import {
	presetStyleParams,
	TEXT_PRESET_GROUPS,
	TEXT_PRESETS,
	type TextPreset,
} from "@/text/presets";
import { TITLE_GROUPS, TITLES } from "@/titles/definitions";
import { drawText } from "@/preview-art/text";
import { fitFontSize, fitTextParams } from "@/text/fit";
import { textFamily } from "@/library/families";
import { LibraryCard, type Stack } from "@/library/components/library-card";
import { LibraryGrid } from "@/library/components/library-grid";
import { LibraryToolbar, NothingFound, useCategory } from "@/library/components/library-toolbar";
import { ElementSetting } from "@/components/editor/panels/properties/components/element-params-tab";
import { usePanelQuery } from "@/search/panel-query";
import { useIsPhone } from "@/utils/phone";
import { makeMatcher } from "@/search/catalog";

function selectedTexts(editor: EditorCore) {
	return editor.timeline
		.getElementsWithTracks({ elements: editor.selection.getSelectedElements() })
		.filter(({ element }) => element.type === "text");
}

/** What a new plain text says until its writer changes it. */
function firstWords(): string {
	return getLanguage() === "ar" ? "اكتب هنا" : "Your text";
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
	const [query, setQuery] = usePanelQuery();
	const searching = query.trim().length > 0;
	const [category, setCategory] = useCategory(searching);
	// Each tab has its own categories.
	useEffect(() => setCategory(null), [mode, setCategory]);
	const matches = makeMatcher(query);
	const groupTitle = new Map(TEXT_PRESET_GROUPS.map((g) => [g.key as string, g.title]));
	const presetHits = TEXT_PRESETS.filter((p) => matches(p.name, p.sample, groupTitle.get(p.group)));
	const titleHits = TITLES.filter((t) => matches(t.name, t.group));

	const handleAddToTimeline = ({ currentTime }: { currentTime: MediaTime }) => {
		const activeScene = editor.scenes.getActiveScene();
		if (!activeScene) return;

		const canvas = editor.project.getActive().settings.canvasSize;
		const element = buildTextElement({
			raw: {
				...DEFAULTS.text.element,
				params: fitTextParams({ params: { ...DEFAULTS.text.element.params, content: firstWords() }, canvas }),
			},
			startTime: currentTime,
		});

		editor.timeline.insertElement({
			element,
			placement: { mode: "auto" },
		});
		// On a phone the words are written here: the keyboard opens at once.
		setTimeout(() => document.querySelector<HTMLTextAreaElement>("[data-write-text] textarea")?.focus(), 100);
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
		const canvas = editor.project.getActive().settings.canvasSize;
		const targets = selectedTexts(editor);
		if (targets.length > 0) {
			editor.timeline.updateElements({
				updates: targets.map(({ track, element }) => ({
					trackId: track.id,
					elementId: element.id,
					patch: { params: fitTextParams({ params: { ...element.params, ...style }, canvas }) } as Partial<TextElement>,
				})),
			});
			toast.success(`${preset.name} style applied`);
			return;
		}
		const element = buildTextElement({
			raw: {
				...DEFAULTS.text.element,
				name: preset.name,
				params: fitTextParams({ params: { ...DEFAULTS.text.element.params, ...style, content: preset.sample }, canvas }),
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

	const groups = category === null ? TEXT_PRESET_GROUPS : TEXT_PRESET_GROUPS.filter((group) => group.key === category);

	return (
		<PanelView title="Text" contentClassName="flex flex-col gap-4 pb-4">
			{!searching && (
				<Tabs value={mode} onValueChange={(v) => setMode(v as "styles" | "titles")} variant="underline">
					<TabsList aria-label="Text type">
						<TabsTrigger value="styles">Styles</TabsTrigger>
						<TabsTrigger value="titles">Titles & intros</TabsTrigger>
					</TabsList>
				</Tabs>
			)}
			<WriteText />
			{!searching && mode === "styles" && (
				// Tap to add it at the playhead, or drag it to its place on the timeline.
				<Button
					variant="secondary"
					className="h-10 w-full"
					onClick={() => handleAddToTimeline({ currentTime: editor.playback.getCurrentTime() })}
					draggable
					onDragStart={(event) =>
						editor.timeline.dragSource.begin({
							dataTransfer: event.dataTransfer,
							dragData: {
								id: "temp-text-id",
								type: DEFAULTS.text.element.type,
								name: DEFAULTS.text.element.name,
								content: firstWords(),
							},
						})
					}
					onDragEnd={() => editor.timeline.dragSource.end()}
				>
					Add plain text
				</Button>
			)}
			<LibraryToolbar
				query={query}
				onQuery={setQuery}
				placeholder="Search text styles"
				categories={mode === "titles" ? TITLE_GROUPS : TEXT_PRESET_GROUPS}
				category={category}
				onCategory={setCategory}
			/>
			{searching ? (
				<>
					{presetHits.length > 0 && (
						<LibraryGrid items={presetHits} flat min={120}>
							{(preset) => <PresetCard preset={preset} onPick={() => void applyPreset(preset)} />}
						</LibraryGrid>
					)}
					{titleHits.length > 0 && <TitlesView only={(t) => titleHits.includes(t)} />}
					{presetHits.length + titleHits.length === 0 && (
						<NothingFound />
					)}
				</>
			) : mode === "titles" ? (
				<TitlesView group={category} />
			) : (
				<>
					<p className="text-muted-foreground text-xs">
						{hasSelectedText
							? "Tap a style to restyle the selected text."
							: "Tap a style to add it. Select a text first to restyle it instead."}
					</p>
					{category === null && <MyTextStyles onPick={(preset) => void applyPreset(preset)} />}
					{groups.map((group) => (
						<div key={group.key} className="flex flex-col gap-1.5">
							<p className="text-muted-foreground text-xs">{group.title}</p>
							<LibraryGrid items={PRESETS_BY_GROUP.get(group.key) ?? []} familyOf={textFamily} min={120}>
								{(preset, stack) => (
									<PresetCard
										preset={preset}
										onPick={() => void applyPreset(preset)}
										stack={stack}
										label={isVariant(preset) ? String(preset.params.fontFamily ?? preset.name) : undefined}
									/>
								)}
							</LibraryGrid>
						</div>
					))}
				</>
			)}
		</PanelView>
	);
}

/** On a phone the settings of a text are in another panel: its words can be written here too. */
function WriteText() {
	const isPhone = useIsPhone();
	const [element, trackId] = useEditor((e) => {
		const texts = selectedTexts(e);
		return texts.length === 1 ? ([texts[0].element, texts[0].track.id] as const) : ([null, ""] as const);
	});
	if (!isPhone || element?.type !== "text") return null;
	return (
		<div
			data-write-text
			onFocusCapture={(event) => {
				// Writing takes the place of the words that were only there to be replaced.
				if (event.target instanceof HTMLTextAreaElement && event.target.value === firstWords()) event.target.select();
			}}
		>
			<ElementSetting key={element.id} element={element} trackId={trackId} name="content" />
		</div>
	);
}

const PRESETS_BY_GROUP = new Map(
	TEXT_PRESET_GROUPS.map((group) => [group.key, TEXT_PRESETS.filter((preset) => preset.group === group.key)]),
);
const FAMILY_SIZES = new Map<string, number>();
for (const preset of TEXT_PRESETS) {
	const family = textFamily(preset);
	if (family) FAMILY_SIZES.set(`${preset.group}/${family}`, (FAMILY_SIZES.get(`${preset.group}/${family}`) ?? 0) + 1);
}
/** One of several fonts in one style: its card is named by the font. */
function isVariant(preset: TextPreset): boolean {
	return (FAMILY_SIZES.get(`${preset.group}/${textFamily(preset)}`) ?? 0) > 1;
}

export function PresetCard({
	preset,
	onPick,
	stack,
	label,
}: {
	preset: TextPreset;
	onPick: () => void;
	stack?: Stack;
	/** Shown instead of the style's name. */
	label?: string;
}) {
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
		<LibraryCard name={label ?? shortName(preset)} stack={stack} onPick={onPick}>
			<canvas ref={canvasRef} width={240} height={120} className="aspect-[2/1] w-full rounded-sm" />
		</LibraryCard>
	);
}

/** The name without the font, which the card already shows. */
function shortName(preset: TextPreset): string {
	const ending = `, ${String(preset.params.fontFamily ?? "")}`;
	return preset.name.endsWith(ending) && ending.length > 2 ? preset.name.slice(0, -ending.length) : preset.name;
}

/** The card shows the text as on a strip of a 1080p frame. */
const CARD = { width: 1440, height: 720 };

function drawPresetPreview({ canvas, preset, style }: { canvas: HTMLCanvasElement; preset: TextPreset; style: TextElement["params"] }) {
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	ctx.fillStyle = "#2f2f2d";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	const params = { ...DEFAULTS.text.element.params, ...style, content: preset.sample, fontSize: 30 };
	const fontSize = fitFontSize({ params, canvas: CARD, maxWidth: 0.86, maxLines: 1 });
	drawText({
		ctx,
		params: { ...params, fontSize, wrap: false },
		canvas: CARD,
		x: CARD.width / 2,
		y: CARD.height / 2,
		scale: canvas.width / CARD.width,
	});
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
								className="bg-background/90 hover:text-destructive absolute top-1 end-1 hidden rounded px-1 text-xs group-hover/style:block phone:block phone:size-8 phone:text-base"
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
