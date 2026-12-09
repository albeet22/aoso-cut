// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEditor } from "@/editor/use-editor";
import { cancelJob, clearFinished, useExportQueue, type JobStatus } from "@/export/queue";
import { cn } from "@/utils/ui";

const STATUS: Record<JobStatus, string> = {
	waiting: "Waiting",
	running: "Exporting",
	done: "Done",
	failed: "Failed",
	cancelled: "Cancelled",
};

/** Header pill showing background exports; opens the list. */
export function ExportQueueIndicator() {
	const editor = useEditor();
	const jobs = useExportQueue((q) => q.jobs);
	if (jobs.length === 0) return null;
	const running = jobs.find((j) => j.status === "running");
	const waiting = jobs.filter((j) => j.status === "waiting").length;
	const label = running
		? `${Math.round(running.progress * 100)}%${waiting > 0 ? ` · +${waiting}` : ""}`
		: waiting > 0
			? `${waiting} waiting`
			: "Exports";
	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					data-export-queue
					className={cn(
						"me-2 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs tabular-nums",
						running ? "border-primary text-primary" : "text-muted-foreground",
					)}
				>
					{running && <span className="bg-primary size-2 animate-pulse rounded-full" />}
					{label}
				</button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-80 p-2">
				<div className="flex flex-col gap-1.5">
					{jobs.map((job) => (
						<div key={job.id} className="flex flex-col gap-1 rounded-md border p-2">
							<div className="flex items-center justify-between gap-2 text-xs">
								<span className="truncate">{job.filename}</span>
								<span className="text-muted-foreground shrink-0">{STATUS[job.status]}</span>
							</div>
							{(job.status === "running" || job.status === "waiting") && (
								<div className="flex items-center gap-2">
									<div className="bg-muted h-1.5 flex-1 overflow-hidden rounded" dir="ltr">
										<div className="bg-primary h-full" style={{ width: `${Math.round(job.progress * 100)}%` }} />
									</div>
									<Button size="sm" variant="text" className="h-6 px-1 text-xs" onClick={() => cancelJob(editor, job.id)}>
										Cancel
									</Button>
								</div>
							)}
						</div>
					))}
					{jobs.some((j) => j.status !== "waiting" && j.status !== "running") && (
						<Button size="sm" variant="outline" onClick={clearFinished}>
							Clear finished
						</Button>
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
}
