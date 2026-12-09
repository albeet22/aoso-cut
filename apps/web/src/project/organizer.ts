// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Folders and pins for the projects page (kept on this computer). */
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ProjectFolder {
	id: string;
	name: string;
}

/** "all", "pinned", or a folder id. */
export type FolderView = string;

interface OrganizerState {
	folders: ProjectFolder[];
	folderOf: Record<string, string>;
	pinned: string[];
	/** Projects kept as templates (shown under Templates, copied to start new work). */
	templates: string[];
	view: FolderView;
	setView: (view: FolderView) => void;
	createFolder: (name: string) => string;
	renameFolder: (id: string, name: string) => void;
	deleteFolder: (id: string) => void;
	moveTo: (projectIds: string[], folderId: string | null) => void;
	togglePin: (projectId: string) => void;
	forget: (projectIds: string[]) => void;
	setTemplate: (projectId: string, isTemplate: boolean) => void;
}

export const useProjectOrganizer = create<OrganizerState>()(
	persist(
		(set) => ({
			folders: [],
			folderOf: {},
			pinned: [],
			templates: [],
			view: "all",
			setView: (view) => set({ view }),
			createFolder: (name) => {
				const id = `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
				set((state) => ({ folders: [...state.folders, { id, name: name.trim() || "New folder" }] }));
				return id;
			},
			renameFolder: (id, name) =>
				set((state) => ({
					folders: state.folders.map((f) => (f.id === id ? { ...f, name: name.trim() || f.name } : f)),
				})),
			deleteFolder: (id) =>
				set((state) => ({
					folders: state.folders.filter((f) => f.id !== id),
					folderOf: Object.fromEntries(Object.entries(state.folderOf).filter(([, folder]) => folder !== id)),
					view: state.view === id ? "all" : state.view,
				})),
			moveTo: (projectIds, folderId) =>
				set((state) => {
					const folderOf = { ...state.folderOf };
					for (const id of projectIds) {
						if (folderId) folderOf[id] = folderId;
						else delete folderOf[id];
					}
					return { folderOf };
				}),
			togglePin: (projectId) =>
				set((state) => ({
					pinned: state.pinned.includes(projectId)
						? state.pinned.filter((id) => id !== projectId)
						: [projectId, ...state.pinned],
				})),
			setTemplate: (projectId, isTemplate) =>
				set((state) => ({
					templates: isTemplate
						? [...state.templates.filter((id) => id !== projectId), projectId]
						: state.templates.filter((id) => id !== projectId),
				})),
			forget: (projectIds) =>
				set((state) => ({
					pinned: state.pinned.filter((id) => !projectIds.includes(id)),
					folderOf: Object.fromEntries(Object.entries(state.folderOf).filter(([id]) => !projectIds.includes(id))),
				})),
		}),
		{ name: "aoso-project-organizer" },
	),
);

/** Projects shown for a folder view, pinned ones first (order otherwise kept). */
export function organizeProjects<T extends { id: string }>(
	projects: T[],
	{
		view,
		folderOf,
		pinned,
		templates = [],
	}: { view: FolderView; folderOf: Record<string, string>; pinned: string[]; templates?: string[] },
): T[] {
	const templateSet = new Set(templates);
	const shown = projects.filter((project) => {
		if (view === "templates") return templateSet.has(project.id);
		if (templateSet.has(project.id)) return false;
		if (view === "all") return true;
		if (view === "pinned") return pinned.includes(project.id);
		return folderOf[project.id] === view;
	});
	const pinnedSet = new Set(pinned);
	return [...shown.filter((p) => pinnedSet.has(p.id)), ...shown.filter((p) => !pinnedSet.has(p.id))];
}
