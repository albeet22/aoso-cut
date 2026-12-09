// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Saving and restoring versions of a stored project. */
import { storageService } from "@/services/storage/service";
import { loadVersion, saveVersion, type VersionSummary } from "./versions";

export async function saveNamedVersion(projectId: string, label: string): Promise<VersionSummary> {
	const project = await storageService.getSerializedProject({ id: projectId });
	if (!project) throw new Error("Project not found");
	return saveVersion(project, "manual", label.trim() || undefined);
}

/** Brings a version back; the state it replaces is kept as a version first. */
export async function restoreVersion(versionId: string): Promise<void> {
	const version = await loadVersion(versionId);
	if (!version) throw new Error("That version is gone");
	const current = await storageService.getSerializedProject({ id: version.projectId });
	if (current) await saveVersion(current, "restore", "Before restoring");
	await storageService.putSerializedProject({
		project: {
			...version.project,
			metadata: {
				...version.project.metadata,
				name: current?.metadata.name ?? version.project.metadata.name,
				updatedAt: new Date().toISOString(),
			},
		},
	});
}
