// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useEditor } from "@/editor/use-editor";
import { commandLabel } from "@/history/labels";
import { cn } from "@/utils/ui";

function time(at?: number): string {
	if (!at) return "";
	return new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** Every step of this session; click one to go back (or forward) to it. */
export function HistoryDialog({ onClose }: { onClose: () => void }) {
	const editor = useEditor();
	const [, setVersion] = useState(0);
	const current = useRef<HTMLButtonElement>(null);
	useEffect(() => editor.command.subscribe(() => setVersion((v) => v + 1)), [editor]);
	const { done, undone } = editor.command.getHistory();

	useEffect(() => {
		current.current?.scrollIntoView({ block: "nearest" });
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-w-md" data-history>
				<DialogHeader>
					<DialogTitle>History</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-2">
					<p className="text-muted-foreground text-xs">
						Click a step to go back to how the project was right after it. Steps after it stay available until you make a new change.
					</p>
					<div className="flex max-h-[55vh] flex-col overflow-y-auto rounded-md border" data-history-list>
						<button
							type="button"
							ref={done.length === 0 ? current : undefined}
							onClick={() => editor.command.jumpTo(-1)}
							className={cn("flex justify-between px-3 py-1.5 text-start text-sm hover:bg-accent", done.length === 0 && "bg-primary/15 font-medium")}
						>
							<span>Start of session</span>
						</button>
						{done.map((step, i) => {
							const isCurrent = i === done.length - 1;
							return (
								<button
									key={`d${i}`}
									type="button"
									ref={isCurrent ? current : undefined}
									onClick={() => editor.command.jumpTo(i)}
									className={cn("flex justify-between gap-2 px-3 py-1.5 text-start text-sm hover:bg-accent", isCurrent && "bg-primary/15 font-medium")}
								>
									<span className="truncate">{`${i + 1}. ${commandLabel(step.command)}`}</span>
									<span className="text-muted-foreground shrink-0 text-xs tabular-nums" dir="ltr">
										{time(step.at)}
									</span>
								</button>
							);
						})}
						{undone.map((step, i) => (
							<button
								key={`u${i}`}
								type="button"
								onClick={() => editor.command.redoSteps(i + 1)}
								className="text-muted-foreground flex justify-between gap-2 px-3 py-1.5 text-start text-sm italic hover:bg-accent"
							>
								<span className="truncate">{`${done.length + i + 1}. ${commandLabel(step.command)}`}</span>
								<span className="shrink-0 text-xs tabular-nums" dir="ltr">
									{time(step.at)}
								</span>
							</button>
						))}
					</div>
				</DialogBody>
				<DialogFooter>
					<Button variant="outline" disabled={done.length === 0} onClick={() => editor.command.undo()}>
						Undo
					</Button>
					<Button variant="outline" disabled={undone.length === 0} onClick={() => editor.command.redo()}>
						Redo
					</Button>
					<Button onClick={onClose}>Done</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
