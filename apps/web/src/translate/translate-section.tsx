// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";
import { type TranslateMode, type TranslateProgress, cancelTranslation, translateCaptions } from "./apply";
import { FROM_LANGUAGES, type LangCode, TO_LANGUAGES } from "./languages";

const KEY = "aoso-translate";

/** Captions panel: translate captions on this device (bilingual or replace). */
export function TranslateSection() {
	const editor = useEditor();
	const [choice, setChoice] = useState<{ from: LangCode | "auto"; to: LangCode; mode: TranslateMode }>(() => {
		try {
			return { from: "auto", to: "en", mode: "bilingual", ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as object) };
		} catch {
			return { from: "auto", to: "en", mode: "bilingual" };
		}
	});
	const [progress, setProgress] = useState<TranslateProgress | null>(null);
	const cancelled = useRef(false);
	const busy = progress !== null;

	const choose = (patch: Partial<typeof choice>) => {
		const next = { ...choice, ...patch };
		setChoice(next);
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {
			// Remembered for now only.
		}
	};

	const run = async () => {
		cancelled.current = false;
		setProgress({ step: "working", done: 0, total: 1 });
		try {
			const count = await translateCaptions({ editor, ...choice, onProgress: setProgress });
			toast.success(`${count} captions translated`, { description: "Tap a caption to fix a word." });
		} catch (error) {
			if (cancelled.current) return;
			const message = error instanceof Error ? error.message : String(error);
			toast.error("Couldn't translate", {
				description: /\b(429|503)\b/.test(message)
					? "The model download server is busy right now. Wait a few minutes and try again."
					: /fetch|network/i.test(message)
						? "The translation model couldn't be downloaded. Check the internet connection."
						: message,
			});
		} finally {
			setProgress(null);
		}
	};

	const status =
		progress?.step === "download"
			? { text: `Downloading the translation model (once): ${Math.round(progress.loaded / 1_048_576)} of ${Math.round(progress.total / 1_048_576)} MB`, value: (progress.loaded / Math.max(1, progress.total)) * 100 }
			: progress
				? { text: `Translating… ${progress.done} of ${progress.total}`, value: (progress.done / Math.max(1, progress.total)) * 100 }
				: null;

	return (
		<div className="flex flex-col gap-4 border-t pt-5" data-translate>
			<div className="flex flex-col gap-0.5">
				<span className="text-sm font-semibold">Translate captions</span>
				<span className="text-muted-foreground text-xs">Each language pair is downloaded once (about 110 MB), then works offline.</span>
			</div>
			<Row label="From" value={choice.from} options={FROM_LANGUAGES} onPick={(from) => choose({ from })} disabled={busy} />
			<Row label="To" value={choice.to} options={TO_LANGUAGES} onPick={(to) => choose({ to })} disabled={busy} />
			<Row
				label="Languages shown"
				value={choice.mode}
				options={[
					{ id: "bilingual", label: "Both languages" },
					{ id: "replace", label: "Translation only" },
				]}
				onPick={(mode) => choose({ mode })}
				disabled={busy}
			/>
			{status ? (
				<div className="flex flex-col gap-2" data-translate-progress>
					<span className="text-xs">{status.text}</span>
					<Progress value={status.value} />
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							cancelled.current = true;
							cancelTranslation();
							setProgress(null);
						}}
					>
						Cancel
					</Button>
				</div>
			) : (
				<Button variant="outline" onClick={() => void run()} data-translate-start>
					Translate captions
				</Button>
			)}
		</div>
	);
}

function Row<T extends string>({
	label,
	value,
	options,
	onPick,
	disabled,
}: {
	label: string;
	value: T;
	options: Array<{ id: T; label: string }>;
	onPick: (id: T) => void;
	disabled?: boolean;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<span className="text-muted-foreground text-xs">{label}</span>
			<div className="flex flex-wrap gap-1.5">
				{options.map((o) => (
					<button
						key={o.id}
						type="button"
						disabled={disabled}
						aria-pressed={value === o.id}
						onClick={() => onPick(o.id)}
						className={cn(
							"rounded-md border border-transparent px-3 py-1.5 text-xs disabled:opacity-50",
							value === o.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
						)}
					>
						{o.label}
					</button>
				))}
			</div>
		</div>
	);
}
