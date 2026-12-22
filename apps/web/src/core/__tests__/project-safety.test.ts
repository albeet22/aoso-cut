// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Work must never be lost or land in another project. */
import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { TProject } from "@/project/types";
import type { TimelineElement } from "@/timeline";

const disk = new Map<string, TProject>();
let saveDelay = 0;
let saves: Array<{ id: string; scenes: number; clips: number }> = [];

mock.module("@/services/storage/service", () => ({
	storageService: {
		saveProject: async ({ project }: { project: TProject }) => {
			saves.push({
				id: project.metadata.id,
				scenes: project.scenes.length,
				clips: project.scenes.reduce((n, s) => n + s.tracks.main.elements.length + s.tracks.overlay.length, 0),
			});
			await new Promise((r) => setTimeout(r, saveDelay));
			disk.set(project.metadata.id, structuredClone(project));
		},
		loadProject: async ({ id }: { id: string }) => {
			const project = disk.get(id);
			return project ? { project: structuredClone(project) } : null;
		},
		loadAllProjectsMetadata: async () => [],
		loadAllMediaAssets: async () => [],
		saveMediaAsset: async () => undefined,
		deleteMediaAsset: async () => undefined,
		deleteProject: async ({ id }: { id: string }) => void disk.delete(id),
		deleteProjectMedia: async () => undefined,
		isQuotaExceededError: () => false,
	},
}));
mock.module("@/services/storage/migrations", () => ({
	CURRENT_PROJECT_VERSION: 1,
	migrations: [],
	runStorageMigrations: async () => undefined,
}));

const { EditorCore } = await import("@/core");
const { buildTextElement } = await import("@/timeline/element-utils");
const { ZERO_MEDIA_TIME, TICKS_PER_SECOND } = await import("@/wasm");
type Core = ReturnType<typeof EditorCore.getInstance>;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function addText(editor: Core, content = "hi") {
	editor.timeline.insertElement({
		element: buildTextElement({ raw: { params: { content } } as never, startTime: ZERO_MEDIA_TIME }),
		placement: { mode: "auto" },
	});
}
const clipsOf = (project: TProject | undefined) =>
	(project?.scenes ?? []).flatMap((s) => [...s.tracks.overlay, s.tracks.main].flatMap((t) => t.elements as TimelineElement[]));
/** The app as it is after the project list has loaded. */
async function openApp(): Promise<Core> {
	const editor = EditorCore.getInstance();
	await editor.project.loadAllProjects();
	return editor;
}

beforeEach(() => {
	disk.clear();
	saves = [];
	saveDelay = 0;
	EditorCore.reset();
});

describe("projects are safe", () => {
	test("leaving while an automatic save is running keeps the last edits and never saves an empty project", async () => {
		const editor = await openApp();
		const id = await editor.project.createNewProject({ name: "A" });
		addText(editor, "one");
		saveDelay = 60;
		const running = editor.save.flush();
		await wait(5);
		addText(editor, "two");
		await editor.project.suspendProject({ id });
		await running;
		await wait(1000);
		expect(clipsOf(disk.get(id))).toHaveLength(2);
		expect(saves.every((s) => s.scenes > 0)).toBe(true);
		expect(editor.project.getActiveOrNull()).toBeNull();
	});

	test("closing right after an edit saves it (prepareExit)", async () => {
		const editor = await openApp();
		const id = await editor.project.createNewProject({ name: "A" });
		addText(editor);
		await editor.project.prepareExit();
		editor.project.closeProject();
		expect(clipsOf(disk.get(id))).toHaveLength(1);
		await wait(900);
		expect(clipsOf(disk.get(id))).toHaveLength(1);
	});

	test("undo never reaches into the project that was open before", async () => {
		const editor = await openApp();
		const a = await editor.project.createNewProject({ name: "A" });
		addText(editor, "from A");
		const b = await editor.project.createNewProject({ name: "B" });
		expect(editor.command.canUndo()).toBe(false);
		editor.command.undo();
		expect(editor.project.getActive().metadata.id).toBe(b);
		expect(editor.timeline.getTotalDuration() as number).toBe(0);
		// A was saved on the way out.
		expect(clipsOf(disk.get(a))).toHaveLength(1);
		await editor.project.loadProject({ id: a });
		expect(editor.command.canUndo()).toBe(false);
		expect(editor.timeline.getTotalDuration() as number).toBeGreaterThan(0);
	});

	test("opening two projects quickly: the last one wins", async () => {
		const editor = await openApp();
		const a = await editor.project.createNewProject({ name: "A" });
		const b = await editor.project.createNewProject({ name: "B" });
		editor.project.closeProject();
		await Promise.all([editor.project.loadProject({ id: a }), editor.project.loadProject({ id: b })]);
		expect(editor.project.getActive().metadata.id).toBe(b);
	});

	test("changes made while saving aren't rolled back", async () => {
		const editor = await openApp();
		await editor.project.createNewProject({ name: "A" });
		saveDelay = 30;
		const saving = editor.save.flush();
		await editor.project.updateSettings({ settings: { canvasSize: { width: 1080, height: 1920 } } });
		await saving;
		expect(editor.project.getActive().settings.canvasSize).toEqual({ width: 1080, height: 1920 });
	});

	test("renaming the open project keeps what isn't saved yet", async () => {
		const editor = await openApp();
		const id = await editor.project.createNewProject({ name: "A" });
		addText(editor);
		await editor.project.updateSettings({ settings: { canvasSize: { width: 10, height: 10 } } });
		await editor.project.renameProject({ id, name: "New name" });
		expect(disk.get(id)?.metadata.name).toBe("New name");
		expect(disk.get(id)?.settings.canvasSize).toEqual({ width: 10, height: 10 });
		expect(clipsOf(disk.get(id))).toHaveLength(1);
	});

	test("undo goes back to the scene the step was made in", async () => {
		const editor = await openApp();
		await editor.project.createNewProject({ name: "A" });
		addText(editor, "main scene");
		const main = editor.scenes.getActiveScene().id;
		const other = await editor.scenes.createScene({ name: "Two", isMain: false });
		await editor.scenes.switchToScene({ sceneId: other });
		addText(editor, "scene two");
		await editor.scenes.switchToScene({ sceneId: main });
		editor.command.undo();
		const scenes = editor.scenes.getScenes();
		expect(scenes.find((s) => s.id === main)?.tracks.overlay).toHaveLength(1);
		expect(scenes.find((s) => s.id === other)?.tracks.overlay).toHaveLength(0);
		// Undoing "new scene" while it is open leaves the main scene open.
		editor.command.undo();
		expect(editor.scenes.getActiveScene().id).toBe(main);
	});

	test("redo after undo finds the same clips (split, then delete a half)", async () => {
		const editor = await openApp();
		await editor.project.createNewProject({ name: "A" });
		addText(editor);
		const track = editor.scenes.getActiveScene().tracks.overlay[0];
		const [right] = editor.timeline.splitElements({
			elements: [{ trackId: track.id, elementId: track.elements[0].id }],
			splitTime: TICKS_PER_SECOND as never,
		});
		editor.timeline.deleteElements({ elements: [right] });
		for (let i = 0; i < 2; i++) editor.command.undo();
		for (let i = 0; i < 2; i++) editor.command.redo();
		expect(editor.scenes.getActiveScene().tracks.overlay[0].elements).toHaveLength(1);
	});

	test("a copied scene is its own: changing it leaves the first one as it was, and is saved", async () => {
		const editor = await openApp();
		const id = await editor.project.createNewProject({ name: "A" });
		addText(editor, "one");
		const first = editor.scenes.getActiveScene();
		const copy = await editor.scenes.createScene({ name: "Scene 2", copyOf: first.id });
		await editor.scenes.switchToScene({ sceneId: copy });
		addText(editor, "two");
		const texts = () =>
			editor.scenes.getScenes().map((s) => clipsOf({ scenes: [s] } as never).map((c) => c.params.content));
		expect(texts()).toEqual([["one"], expect.arrayContaining(["one", "two"])]);
		await editor.save.flush();
		expect(disk.get(id)?.scenes.map((s) => clipsOf({ scenes: [s] } as never).length)).toEqual([1, 2]);
		expect(disk.get(id)?.currentSceneId).toBe(copy);
		editor.command.undo();
		editor.command.undo();
		expect(editor.scenes.getScenes().map((s) => s.id)).toEqual([first.id]);
		expect(editor.scenes.getActiveScene().id).toBe(first.id);
	});
});
