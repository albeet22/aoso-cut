// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Your own project templates: a template is a saved copy of a project (with
 * its media); starting from it makes a fresh copy, so the template stays as
 * it was.
 */
import type { EditorCore } from "@/core";
import { useProjectOrganizer } from "@/project/organizer";

const stripCopyNumber = (name: string) => name.replace(/^\(\d+\)\s+/, "");

export async function saveProjectAsTemplate(editor: EditorCore, projectId: string, name?: string): Promise<string> {
	if (editor.project.getActiveOrNull()?.metadata.id === projectId) await editor.project.saveCurrentProject();
	const [copyId] = await editor.project.duplicateProjects({ ids: [projectId] });
	if (!copyId) throw new Error("Couldn't copy the project");
	const source = editor.project.getSavedProjects().find((p) => p.id === projectId);
	await editor.project.renameProject({ id: copyId, name: name?.trim() || stripCopyNumber(source?.name ?? "Template") });
	useProjectOrganizer.getState().setTemplate(copyId, true);
	return copyId;
}

/** A new project copied from a template; returns its id (open it next). */
export async function startFromTemplate(editor: EditorCore, templateId: string): Promise<string> {
	const [copyId] = await editor.project.duplicateProjects({ ids: [templateId] });
	if (!copyId) throw new Error("Couldn't copy the template");
	const template = editor.project.getSavedProjects().find((p) => p.id === templateId);
	await editor.project.renameProject({ id: copyId, name: stripCopyNumber(template?.name ?? "New project") });
	useProjectOrganizer.getState().setTemplate(copyId, false);
	return copyId;
}
