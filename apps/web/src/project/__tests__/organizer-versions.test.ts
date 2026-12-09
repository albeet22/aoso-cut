import { describe, expect, test } from "bun:test";
import { organizeProjects } from "../organizer";
import { AUTO_INTERVAL_MS, countClips, fingerprintProject, isAutoVersionDue, versionsToPrune, type VersionSummary } from "../versions";

describe("project organizer", () => {
	const projects = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
	test("folders filter and pins come first", () => {
		const state = { folderOf: { b: "f1", c: "f1" }, pinned: ["c", "d"] };
		expect(organizeProjects(projects, { view: "all", ...state }).map((p) => p.id)).toEqual(["c", "d", "a", "b"]);
		expect(organizeProjects(projects, { view: "f1", ...state }).map((p) => p.id)).toEqual(["c", "b"]);
		expect(organizeProjects(projects, { view: "pinned", ...state }).map((p) => p.id)).toEqual(["c", "d"]);
	});
});

describe("version history", () => {
	const summary = (id: string, savedAt: number, kind: VersionSummary["kind"] = "auto"): VersionSummary => ({
		id,
		projectId: "p",
		savedAt,
		kind,
		fingerprint: "x",
		clips: 0,
	});

	test("automatic copies only when changed and 10 minutes passed", () => {
		expect(isAutoVersionDue(undefined, 0, "x")).toBe(true);
		expect(isAutoVersionDue(summary("1", 0), AUTO_INTERVAL_MS * 2, "x")).toBe(false);
		expect(isAutoVersionDue(summary("1", 0), AUTO_INTERVAL_MS - 1, "y")).toBe(false);
		expect(isAutoVersionDue(summary("1", 0), AUTO_INTERVAL_MS, "y")).toBe(true);
	});

	test("prunes only the oldest automatic copies", () => {
		const versions = [summary("a", 1), summary("b", 2), summary("m", 0, "manual"), summary("c", 3)];
		expect(versionsToPrune(versions, 2)).toEqual(["a"]);
	});

	test("fingerprint follows the edit", () => {
		const base = { scenes: [{ tracks: { main: { elements: [1, 2] }, overlay: [{ elements: [3] }], audio: [] } }], settings: { fps: 30 } };
		const changed = { ...base, settings: { fps: 60 } };
		// biome-ignore lint: test data
		expect(fingerprintProject(base as any)).not.toBe(fingerprintProject(changed as any));
		// biome-ignore lint: test data
		expect(countClips(base as any)).toBe(3);
	});
});
