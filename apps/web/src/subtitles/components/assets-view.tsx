import { Button } from "@/components/ui/button";
import { AutoCaptionsSection } from "@/auto-captions/auto-captions-section";
import { downloadBuffer } from "@/export";
import { getAndroid } from "@/android/bridge";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { useReducer, useRef, useState } from "react";
import { toast } from "sonner";
import { buildSrt } from "@/subtitles/export-srt";
import {
	DEFAULT_KARAOKE_COLOR,
	TEXT_REVEAL_PRESETS,
	type TextReveal,
	type TextRevealType,
} from "@/text/reveal";
import type { EditorCore } from "@/core";
import type { TextElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";
import { cn } from "@/utils/ui";
import { useEditor } from "@/editor/use-editor";
import { insertCaptionChunksAsTextTrack } from "@/subtitles/insert";
import { parseSubtitleFile } from "@/subtitles/parse";
import type { CaptionChunk } from "@/subtitles/types";
import { Spinner } from "@/components/ui/spinner";
import {
	Section,
	SectionContent,
} from "@/components/section";
import { CloudUploadIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

type ProcessingState =
	| { status: "idle"; error: string | null; warnings: string[] }
	| { status: "processing"; step: string };

type ProcessingAction =
	| { type: "start"; step: string }
	| { type: "update_step"; step: string }
	| { type: "succeed"; warnings: string[] }
	| { type: "fail"; error: string };

const IDLE_STATE: ProcessingState = {
	status: "idle",
	error: null,
	warnings: [],
};

/* eslint-disable opencut/prefer-object-params -- React reducers must accept (state, action). */
function processingReducer(
	state: ProcessingState,
	action: ProcessingAction,
): ProcessingState {
	switch (action.type) {
		case "start":
			return { status: "processing", step: action.step };
		case "update_step":
			if (state.status !== "processing") return state;
			return { status: "processing", step: action.step };
		case "succeed":
			return { status: "idle", error: null, warnings: action.warnings };
		case "fail":
			return { status: "idle", error: action.error, warnings: [] };
	}
}
/* eslint-enable opencut/prefer-object-params */

export function Captions() {
	const [processing, dispatch] = useReducer(processingReducer, IDLE_STATE);
	const containerRef = useRef<HTMLDivElement>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const editor = useEditor();

	const isProcessing = processing.status === "processing";

	const insertCaptions = ({
		captions,
	}: {
		captions: CaptionChunk[];
	}): boolean => {
		const trackId = insertCaptionChunksAsTextTrack({ editor, captions });
		return trackId !== null;
	};

	const handleImportClick = () => {
		fileInputRef.current?.click();
	};

	const handleImportFile = async ({ file }: { file: File }) => {
		dispatch({ type: "start", step: "Reading subtitle file..." });
		try {
			const input = await file.text();
			const result = parseSubtitleFile({
				fileName: file.name,
				input,
			});

			if (result.captions.length === 0) {
				dispatch({
					type: "fail",
					error: "No valid subtitle cues were found in the subtitle file",
				});
				return;
			}

			dispatch({ type: "update_step", step: "Importing subtitles..." });

			if (!insertCaptions({ captions: result.captions })) {
				dispatch({ type: "fail", error: "No captions were generated" });
				return;
			}

			const nextWarnings = [...result.warnings];
			if (result.skippedCueCount > 0) {
				nextWarnings.unshift(
					`Imported ${result.captions.length} subtitle cue(s) and skipped ${result.skippedCueCount} malformed cue(s).`,
				);
			}

			dispatch({ type: "succeed", warnings: nextWarnings });
		} catch (error) {
			console.error("Subtitle import failed:", error);
			dispatch({
				type: "fail",
				error:
					error instanceof Error
						? error.message
						: "An unexpected error occurred",
			});
		}
	};

	const handleFileChange = async ({
		event,
	}: {
		event: React.ChangeEvent<HTMLInputElement>;
	}) => {
		const file = event.target.files?.[0];
		if (event.target) {
			event.target.value = "";
		}
		if (!file) return;

		await handleImportFile({ file });
	};

	const error = processing.status === "idle" ? processing.error : null;
	const warnings = processing.status === "idle" ? processing.warnings : [];

	return (
		<PanelView
			title="Captions"
			contentClassName="px-0 flex flex-col h-full"
			ref={containerRef}
		>
			<input
				ref={fileInputRef}
				type="file"
				accept=".srt,.ass"
				className="hidden"
				onChange={(event) => void handleFileChange({ event })}
			/>
			<Section
				showTopBorder={false}
				showBottomBorder={false}
				className="flex-1"
			>
				<SectionContent className="flex flex-col gap-4 h-full pt-1">
					<AutoCaptionsSection />
					<p className="text-muted-foreground text-sm">
						Import a subtitle file (.srt or .ass) to add captions as editable
						text on the timeline.
					</p>
					<Button
						type="button"
						className="w-full items-center justify-center gap-1.5"
						onClick={handleImportClick}
						disabled={isProcessing}
					>
						{isProcessing ? (
							<Spinner className="mr-1" />
						) : (
							<HugeiconsIcon icon={CloudUploadIcon} />
						)}
						{isProcessing ? processing.step : "Import subtitles (.srt / .ass)"}
					</Button>
					{error && (
						<div className="bg-destructive/10 border-destructive/20 rounded-md border p-3">
							<p className="text-destructive text-sm">{error}</p>
						</div>
					)}
					<CaptionTools />
					{warnings.length > 0 && (
						<div className="rounded-md border border-amber-500/20 bg-amber-500/10 p-3">
							<ul className="space-y-1 text-sm text-amber-700">
								{warnings.map((warning) => (
									<li key={warning}>{warning}</li>
								))}
							</ul>
						</div>
					)}
				</SectionContent>
			</Section>
		</PanelView>
	);
}

interface TextTarget {
	trackId: string;
	element: TextElement;
}

/** Selected text clips, or every caption clip when no text is selected. */
function getCaptionTargets(editor: EditorCore): TextTarget[] {
	const tracks = editor.scenes.getActiveScene().tracks;
	const all: TextTarget[] = [];
	for (const track of tracks.overlay) {
		if (track.type !== "text") continue;
		for (const element of track.elements) all.push({ trackId: track.id, element });
	}
	const selected = new Set(editor.selection.getSelectedElements().map((ref) => ref.elementId));
	const selectedText = all.filter((target) => selected.has(target.element.id));
	if (selectedText.length > 0) return selectedText;
	const captions = all.filter((target) => target.element.name.startsWith("Caption"));
	return captions.length > 0 ? captions : all;
}

function CaptionTools() {
	const editor = useEditor();
	const [color, setColor] = useState(DEFAULT_KARAOKE_COLOR);

	const applyReveal = (type: TextRevealType | null) => {
		const targets = getCaptionTargets(editor);
		if (targets.length === 0) {
			toast.info("Add captions or text first");
			return;
		}
		const reveal: TextReveal | undefined = type
			? { type, ...(type === "karaoke" ? { color } : {}) }
			: undefined;
		editor.timeline.updateElements({
			updates: targets.map(({ trackId, element }) => ({
				trackId,
				elementId: element.id,
				patch: { textReveal: reveal },
			})),
		});
		toast.success(
			type ? `Animation applied to ${targets.length} text clip(s)` : "Animation removed",
		);
	};

	const exportSrt = async () => {
		const tracks = editor.scenes.getActiveScene().tracks;
		const cues = tracks.overlay
			.filter((track) => track.type === "text")
			.flatMap((track) => track.elements)
			.map((element) => ({
				start: element.startTime / TICKS_PER_SECOND,
				end: (element.startTime + element.duration) / TICKS_PER_SECOND,
				text: String((element as TextElement).params.content ?? ""),
			}));
		const srt = buildSrt(cues);
		if (!srt) {
			toast.info("There is no text on the timeline to export");
			return;
		}
		const name = `${editor.project.getActive().metadata.name || "captions"}.srt`;
		const blob = new Blob(["\uFEFF", srt], { type: "application/x-subrip" });
		const picker = (window as unknown as {
			showSaveFilePicker?: (options: unknown) => Promise<{ createWritable: () => Promise<FileSystemWritableFileStream> }>;
		}).showSaveFilePicker;
		try {
			if (picker) {
				const handle = await picker({
					suggestedName: name,
					types: [{ description: "Subtitles", accept: { "application/x-subrip": [".srt"] } }],
				});
				const writable = await handle.createWritable();
				await writable.write(blob);
				await writable.close();
			} else {
				// Goes to the phone's Downloads in the Android app.
				downloadBuffer({ buffer: await blob.arrayBuffer(), filename: name, mimeType: "application/x-subrip" });
				if (getAndroid()) return;
			}
			toast.success("Subtitles saved", { description: name });
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") return;
			toast.error("Couldn't save the subtitles");
		}
	};

	return (
		<div className="flex flex-col gap-4">
			<Button type="button" variant="outline" className="w-full" onClick={() => void exportSrt()}>
				Export subtitles (.srt)
			</Button>
			<div className="flex flex-col gap-2">
				<span className="text-sm font-medium">Caption animation</span>
				<p className="text-muted-foreground text-xs">
					Applies to the selected text, or to all captions when none is selected.
				</p>
				<div className="grid grid-cols-2 gap-1.5">
					<RevealChip label="None" hint="Static text" onClick={() => applyReveal(null)} />
					{TEXT_REVEAL_PRESETS.map((preset) => (
						<RevealChip
							key={preset.type}
							label={preset.name}
							hint={preset.hint}
							onClick={() => applyReveal(preset.type)}
						/>
					))}
				</div>
				<label className="text-muted-foreground flex items-center gap-2 text-xs">
					Karaoke colour
					<input
						type="color"
						value={color}
						onChange={(event) => setColor(event.target.value)}
						className="h-6 w-10 cursor-pointer rounded border"
						aria-label="Karaoke colour"
					/>
				</label>
			</div>
		</div>
	);
}

function RevealChip({ label, hint, onClick }: { label: string; hint: string; onClick: () => void }) {
	return (
		<button
			type="button"
			onClick={onClick}
			title={hint}
			className={cn(
				"flex flex-col items-start rounded-md border px-2 py-1.5 text-left transition-colors",
				"border-border hover:bg-accent",
			)}
		>
			<span className="text-xs font-medium">{label}</span>
			<span className="text-muted-foreground text-[0.65rem]">{hint}</span>
		</button>
	);
}
