// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Version history: copies of a project's edit (not its media) taken while
 * you work, so an earlier state can be brought back.
 *
 * - An automatic copy at most every 10 minutes while the project changes.
 * - A named copy whenever you ask for one.
 * - Restoring first keeps a copy of the current state, so it can be undone.
 * Up to 30 automatic copies are kept per project; named ones stay.
 */
import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import type { SerializedProject } from "@/services/storage/types";

export type VersionKind = "auto" | "manual" | "restore";

export interface ProjectVersion {
	id: string;
	projectId: string;
	savedAt: number;
	kind: VersionKind;
	label?: string;
	fingerprint: string;
	clips: number;
	project: SerializedProject;
}

export type VersionSummary = Omit<ProjectVersion, "project">;

export const AUTO_INTERVAL_MS = 10 * 60 * 1000;
export const MAX_AUTO_VERSIONS = 30;

const adapter = new IndexedDBAdapter<Omit<ProjectVersion, "id">>({
	dbName: "aoso-project-versions",
	storeName: "versions",
	version: 1,
});

/** Short hash of the edit, to skip copies when nothing changed. */
export function fingerprintProject(project: Pick<SerializedProject, "scenes" | "settings">): string {
	const text = JSON.stringify([project.scenes, project.settings]);
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return `${(hash >>> 0).toString(16)}-${text.length}`;
}

export function countClips(project: Pick<SerializedProject, "scenes">): number {
	let clips = 0;
	for (const scene of project.scenes ?? []) {
		const tracks = scene.tracks as unknown as { main?: { elements: unknown[] }; overlay?: Array<{ elements: unknown[] }>; audio?: Array<{ elements: unknown[] }> };
		clips += tracks.main?.elements.length ?? 0;
		for (const track of [...(tracks.overlay ?? []), ...(tracks.audio ?? [])]) clips += track.elements.length;
	}
	return clips;
}

/** Whether a new automatic copy is due. */
export function isAutoVersionDue(latest: VersionSummary | undefined, now: number, fingerprint: string): boolean {
	if (!latest) return true;
	if (latest.fingerprint === fingerprint) return false;
	return now - latest.savedAt >= AUTO_INTERVAL_MS;
}

/** Ids of the oldest automatic copies beyond the limit. */
export function versionsToPrune(versions: VersionSummary[], keep = MAX_AUTO_VERSIONS): string[] {
	const autos = versions.filter((v) => v.kind === "auto").sort((a, b) => b.savedAt - a.savedAt);
	return autos.slice(keep).map((v) => v.id);
}

const keyFor = (projectId: string, savedAt: number) => `${projectId}::${savedAt}`;

async function allFor(projectId: string): Promise<ProjectVersion[]> {
	const keys = (await adapter.list()).filter((key) => key.startsWith(`${projectId}::`));
	const records = await Promise.all(keys.map((key) => adapter.get(key)));
	return records
		.map((record, i) => (record ? ({ ...record, id: keys[i] } as ProjectVersion) : null))
		.filter((v): v is ProjectVersion => v !== null)
		.sort((a, b) => b.savedAt - a.savedAt);
}

export async function listVersions(projectId: string): Promise<VersionSummary[]> {
	return (await allFor(projectId)).map(({ project: _project, ...summary }) => summary);
}

export async function saveVersion(
	project: SerializedProject,
	kind: VersionKind,
	label?: string,
): Promise<VersionSummary> {
	const projectId = project.metadata.id;
	const savedAt = Date.now();
	const record = {
		projectId,
		savedAt,
		kind,
		...(label && { label }),
		fingerprint: fingerprintProject(project),
		clips: countClips(project),
		project: JSON.parse(JSON.stringify(project)) as SerializedProject,
	};
	const id = keyFor(projectId, savedAt);
	await adapter.set({ key: id, value: record });
	if (kind === "auto") {
		const pruned = versionsToPrune(await listVersions(projectId));
		await Promise.all(pruned.map((key) => adapter.remove(key)));
	}
	const { project: _project, ...summary } = { ...record, id };
	return summary;
}

let lastChecked = new Map<string, string>();

/** Called after every save; takes an automatic copy when one is due. */
export async function maybeAutoVersion(project: SerializedProject): Promise<void> {
	const fingerprint = fingerprintProject(project);
	const projectId = project.metadata.id;
	if (lastChecked.get(projectId) === fingerprint) return;
	lastChecked.set(projectId, fingerprint);
	const [latest] = await listVersions(projectId);
	if (isAutoVersionDue(latest, Date.now(), fingerprint)) {
		await saveVersion(project, "auto");
	}
}

export async function loadVersion(id: string): Promise<ProjectVersion | null> {
	const record = await adapter.get(id);
	return record ? ({ ...record, id } as ProjectVersion) : null;
}

export async function deleteVersions(projectId: string): Promise<void> {
	const keys = (await adapter.list()).filter((key) => key.startsWith(`${projectId}::`));
	await Promise.all(keys.map((key) => adapter.remove(key)));
	lastChecked = new Map([...lastChecked].filter(([id]) => id !== projectId));
}

export async function deleteVersion(id: string): Promise<void> {
	await adapter.remove(id);
}
