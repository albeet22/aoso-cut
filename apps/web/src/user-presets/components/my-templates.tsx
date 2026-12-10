// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { editorHref } from "@/app-target";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { useProjectOrganizer } from "@/project/organizer";
import { saveProjectAsTemplate, startFromTemplate } from "@/user-presets/project-templates";

/** Templates tab: save this project as a template, or start a new project from one of yours. */
export function MyTemplates() {
	const editor = useEditor();
	const router = useRouter();
	const templates = useProjectOrganizer((state) => state.templates);
	const saved = useEditor((e) => e.project.getSavedProjects());
	const activeId = useEditor((e) => e.project.getActiveOrNull()?.metadata.id);
	const mine = saved.filter((p) => templates.includes(p.id));
	const [busy, setBusy] = useState(false);

	const save = async () => {
		if (!activeId) return;
		setBusy(true);
		try {
			await saveProjectAsTemplate(editor, activeId);
			toast.success("Saved as a template", { description: "Start new projects from it here or on the projects page." });
		} catch (error) {
			toast.error("Couldn't save the template", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	const start = async (id: string) => {
		setBusy(true);
		try {
			await editor.project.saveCurrentProject();
			const copy = await startFromTemplate(editor, id);
			router.push(editorHref(copy));
		} catch (error) {
			toast.error("Couldn't start from the template", { description: error instanceof Error ? error.message : undefined });
			setBusy(false);
		}
	};

	return (
		<div className="flex flex-col gap-2 rounded-lg border p-3" data-my-templates>
			<div className="flex items-center justify-between gap-2">
				<span className="text-sm font-medium">My templates</span>
				<Button size="sm" variant="outline" disabled={busy || !activeId} onClick={() => void save()}>
					Save this project as a template
				</Button>
			</div>
			{mine.length === 0 ? (
				<p className="text-muted-foreground text-xs">
					Make a video you like, save it as a template, then start new projects from it with the same look, texts and music.
				</p>
			) : (
				<div className="grid grid-cols-2 gap-2">
					{mine.map((template) => (
						<button
							key={template.id}
							type="button"
							disabled={busy}
							onClick={() => void start(template.id)}
							title="Start a new project from this template"
							className="hover:border-primary flex flex-col gap-1 overflow-hidden rounded-md border text-start disabled:opacity-50"
						>
							{template.thumbnail ? (
								<img src={template.thumbnail} alt={template.name} className="aspect-video w-full object-cover" />
							) : (
								<div className="bg-muted aspect-video w-full" />
							)}
							<span className="truncate px-1.5 pb-1 text-xs">{template.name}</span>
						</button>
					))}
				</div>
			)}
		</div>
	);
}
