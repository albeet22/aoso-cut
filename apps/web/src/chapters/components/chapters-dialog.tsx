// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useEditor } from "@/editor/use-editor";
import { downloadBlob } from "@/utils/browser";
import { TICKS_PER_SECOND, type MediaTime } from "@/wasm";
import {
	chapterProblems,
	chaptersFromBookmarks,
	chaptersText,
	formatChapterTime,
	type ChapterProblem,
} from "@/chapters/chapters";

const PROBLEM_TEXT: Record<ChapterProblem, string> = {
	"too-few": "YouTube needs at least 3 chapters. Add bookmarks (M) on the timeline.",
	"too-short": "Each chapter must be at least 10 seconds long.",
	"no-zero": "The first chapter must start at 0:00.",
};

/** Bookmarks → YouTube chapters, with a description to copy. */
export function ChaptersDialog({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (open: boolean) => void }) {
	const editor = useEditor();
	const bookmarks = useEditor((e) => e.scenes.getActiveScene().bookmarks);
	const total = useEditor((e) => e.timeline.getTotalDuration()) / TICKS_PER_SECOND;
	const project = editor.project.getActive();
	const [description, setDescription] = useState("");
	const [intro, setIntro] = useState("Intro");

	const chapters = useMemo(
		() => chaptersFromBookmarks(bookmarks.map((b) => ({ seconds: b.time / TICKS_PER_SECOND, note: b.note })), intro),
		[bookmarks, intro],
	);
	const problems = chapterProblems(chapters, total);
	const text = [description.trim(), chapters.length > 1 ? chaptersText(chapters, total) : ""].filter(Boolean).join("\n\n");

	const rename = (start: number, title: string) => {
		const bookmark = bookmarks.find((b) => Math.floor(b.time / TICKS_PER_SECOND) === start);
		if (bookmark) void editor.scenes.updateBookmark({ time: bookmark.time as MediaTime, updates: { note: title } });
		else if (start === 0) setIntro(title);
	};

	return (
		<Dialog open={isOpen} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-xl" data-chapters-dialog>
				<DialogHeader>
					<DialogTitle>Chapters & description</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-3">
					<Textarea
						value={description}
						onChange={(e) => setDescription(e.target.value)}
						placeholder="What's the video about? (optional)"
						rows={3}
					/>
					<div className="flex flex-col gap-1.5">
						<span className="text-muted-foreground text-xs">
							Chapters come from the timeline's bookmarks; their names are the bookmark notes.
						</span>
						{chapters.map((chapter) => (
							<div key={chapter.start} className="flex items-center gap-2">
								<span className="text-muted-foreground w-14 shrink-0 text-xs tabular-nums" dir="ltr">
									{formatChapterTime(chapter.start, total >= 3600)}
								</span>
								<Input
									defaultValue={chapter.title}
									className="h-8"
									onBlur={(e) => e.target.value.trim() !== chapter.title && rename(chapter.start, e.target.value.trim())}
								/>
								<Button
									size="sm"
									variant="text"
									className="text-xs"
									onClick={() => editor.playback.seek({ time: Math.round(chapter.start * TICKS_PER_SECOND) as MediaTime })}
								>
									Go
								</Button>
							</div>
						))}
					</div>
					{problems.length > 0 && (
						<ul className="flex flex-col gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
							{problems.map((p) => (
								<li key={p}>{PROBLEM_TEXT[p]}</li>
							))}
						</ul>
					)}
					<pre className="bg-muted max-h-40 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap" dir="auto" data-chapters-text>
						{text || " "}
					</pre>
				</DialogBody>
				<DialogFooter>
					<Button
						variant="outline"
						onClick={() =>
							downloadBlob({
								blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
								filename: `${project.metadata.name || "video"} description.txt`,
							})
						}
					>
						Save as .txt
					</Button>
					<Button
						onClick={async () => {
							try {
								await navigator.clipboard.writeText(text);
								toast.success("Copied", { description: "Paste it into the YouTube description." });
							} catch {
								toast.error("Couldn't copy; use Save as .txt instead");
							}
						}}
					>
						Copy description
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
