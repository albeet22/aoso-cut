// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Background exports: each job keeps a copy of the timeline from when it was
 * queued, so you can keep editing; jobs run one after another.
 */
import { toast } from "sonner";
import { create } from "zustand";
import type { EditorCore } from "@/core";
import { downloadBuffer, type ExportOptions } from "@/export";
import { useShare } from "@/export/components/share-dialog";
import type { SaveTarget } from "@/export/target";

export type JobStatus = "waiting" | "running" | "done" | "failed" | "cancelled";

export interface ExportJob {
	id: string;
	filename: string;
	/** The file it is written to while it is made. */
	target?: SaveTarget;
	mimeType: string;
	options: ExportOptions;
	status: JobStatus;
	progress: number;
	error?: string;
}

interface QueueState {
	jobs: ExportJob[];
	update: (id: string, patch: Partial<ExportJob>) => void;
}

export const useExportQueue = create<QueueState>()((set) => ({
	jobs: [],
	update: (id, patch) => set((state) => ({ jobs: state.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) })),
}));

let pumping = false;

export function isQueueRunning(): boolean {
	return useExportQueue.getState().jobs.some((j) => j.status === "running");
}

export function queueExport(editor: EditorCore, job: Omit<ExportJob, "id" | "status" | "progress">): void {
	const id = `x-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
	useExportQueue.setState((state) => ({ jobs: [...state.jobs, { ...job, id, status: "waiting", progress: 0 }] }));
	void pump(editor);
}

export function cancelJob(editor: EditorCore, id: string): void {
	const job = useExportQueue.getState().jobs.find((j) => j.id === id);
	if (!job) return;
	if (job.status === "running") editor.project.cancelExport();
	else if (job.status === "waiting") {
		useExportQueue.getState().update(id, { status: "cancelled" });
		void job.target?.writable.abort().catch(() => undefined);
	}
}

export function clearFinished(): void {
	useExportQueue.setState((state) => ({ jobs: state.jobs.filter((j) => j.status === "waiting" || j.status === "running") }));
}

async function pump(editor: EditorCore): Promise<void> {
	if (pumping) return;
	pumping = true;
	try {
		for (;;) {
			const next = useExportQueue.getState().jobs.find((j) => j.status === "waiting");
			if (!next) break;
			// Wait for any export started from the Export window to finish.
			while (editor.project.getExportState().isExporting) await new Promise((r) => setTimeout(r, 500));
			const { update } = useExportQueue.getState();
			update(next.id, { status: "running", progress: 0 });
			const timer = setInterval(() => update(next.id, { progress: editor.project.getExportState().progress }), 300);
			try {
				const result = await editor.project.export({ options: { ...next.options, writable: next.target?.writable } });
				if (result.cancelled) {
					update(next.id, { status: "cancelled" });
				} else if (result.success) {
					if (result.buffer) downloadBuffer({ buffer: result.buffer, filename: next.filename, mimeType: next.mimeType });
					update(next.id, { status: "done", progress: 1 });
					const onPhone = next.target?.saved?.();
					toast.success("Export finished", {
						description: onPhone?.where ?? next.filename,
						action: {
							label: "Share",
							onClick: onPhone?.share ?? (() => useShare.getState().open({ name: next.filename, path: next.target?.path })),
						},
					});
				} else {
					update(next.id, { status: "failed", error: result.error });
					toast.error("Export failed", { description: next.filename });
				}
			} catch (error) {
				update(next.id, { status: "failed", error: error instanceof Error ? error.message : String(error) });
			} finally {
				clearInterval(timer);
				editor.project.clearExportState();
			}
		}
	} finally {
		pumping = false;
	}
}
