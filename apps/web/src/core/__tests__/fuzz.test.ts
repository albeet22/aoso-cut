// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Hammers the editor with random edits and checks after every one that the
 * timeline is still sound: nothing overlaps on a track, every time is a whole,
 * non-negative number of ticks, clips show footage that exists, ids are
 * unique — and that undoing and redoing everything gives back the same states.
 */
import { beforeAll, describe, expect, mock, test } from "bun:test";

mock.module("@/services/storage/service", () => ({
	storageService: {
		saveProject: async () => undefined,
		loadProject: async () => null,
		saveMediaAsset: async () => undefined,
		deleteMediaAsset: async () => undefined,
		deleteProject: async () => undefined,
		deleteProjectMedia: async () => undefined,
		isQuotaExceededError: () => false,
	},
}));

import type { SceneTracks, TimelineElement, TimelineTrack } from "@/timeline";
import type { MediaAsset } from "@/media/types";
import type { MediaTime } from "@/wasm";

type Core = import("@/core").EditorCore;

let modules: {
	EditorCore: typeof import("@/core").EditorCore;
	buildElementFromMedia: typeof import("@/timeline/element-utils").buildElementFromMedia;
	buildTextElement: typeof import("@/timeline/element-utils").buildTextElement;
	buildDefaultScene: typeof import("@/timeline/scenes").buildDefaultScene;
	TracksSnapshotCommand: typeof import("@/commands/timeline").TracksSnapshotCommand;
	ranges: typeof import("@/smart-cut/ranges");
	groupMove: typeof import("@/timeline/group-move");
	resize: typeof import("@/timeline/group-resize");
	resizeController: typeof import("@/timeline/controllers/resize-controller");
	retime: typeof import("@/retime");
	TICKS: number;
};

beforeAll(async () => {
	modules = {
		EditorCore: (await import("@/core")).EditorCore,
		buildElementFromMedia: (await import("@/timeline/element-utils")).buildElementFromMedia,
		buildTextElement: (await import("@/timeline/element-utils")).buildTextElement,
		buildDefaultScene: (await import("@/timeline/scenes")).buildDefaultScene,
		TracksSnapshotCommand: (await import("@/commands/timeline")).TracksSnapshotCommand,
		ranges: await import("@/smart-cut/ranges"),
		groupMove: await import("@/timeline/group-move"),
		resize: await import("@/timeline/group-resize"),
		resizeController: await import("@/timeline/controllers/resize-controller"),
		retime: await import("@/retime"),
		TICKS: (await import("@/wasm")).TICKS_PER_SECOND,
	};
});

function random(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const ASSETS: MediaAsset[] = [
	{ id: "v1", name: "one.mp4", type: "video", duration: 12.345, width: 1920, height: 1080, fps: 30, hasAudio: true, file: new File(["a"], "one.mp4") },
	{ id: "v2", name: "two.mp4", type: "video", duration: 5.01, width: 1080, height: 1920, fps: 29.97, hasAudio: false, file: new File(["b"], "two.mp4") },
	{ id: "i1", name: "pic.png", type: "image", width: 800, height: 600, file: new File(["c"], "pic.png") },
	{ id: "a1", name: "song.mp3", type: "audio", duration: 33.3, file: new File(["d"], "song.mp3") },
];

function freshEditor(): Core {
	const { EditorCore, buildDefaultScene } = modules;
	EditorCore.reset();
	const editor = EditorCore.getInstance();
	editor.save.stop();
	const scene = buildDefaultScene({ name: "Main scene", isMain: true });
	editor.project.setActiveProject({
		project: {
			metadata: { id: "p", name: "p", duration: 0 as MediaTime, createdAt: new Date(), updatedAt: new Date() },
			scenes: [scene],
			currentSceneId: scene.id,
			settings: {
				fps: { numerator: 30, denominator: 1 },
				canvasSize: { width: 1920, height: 1080 },
				canvasSizeMode: "preset",
				lastCustomCanvasSize: null,
				originalCanvasSize: null,
				background: { type: "color", color: "#000000" },
			},
			version: 1,
		},
	});
	editor.media.setAssets({ assets: ASSETS });
	editor.scenes.initializeScenes({ scenes: [scene], currentSceneId: scene.id });
	editor.command.isMagnetEnabled = true;
	return editor;
}

const allTracks = (tracks: SceneTracks): TimelineTrack[] => [...tracks.overlay, tracks.main, ...tracks.audio];

function problems(tracks: SceneTracks): string[] {
	const found: string[] = [];
	const ids = new Set<string>();
	for (const track of allTracks(tracks)) {
		const elements = [...(track.elements as TimelineElement[])].sort((a, b) => a.startTime - b.startTime);
		for (const [i, e] of elements.entries()) {
			if (ids.has(e.id)) found.push(`duplicate id ${e.type}`);
			ids.add(e.id);
			for (const key of ["startTime", "duration", "trimStart", "trimEnd"] as const) {
				if (!Number.isInteger(e[key])) found.push(`${e.type}.${key} is not whole: ${e[key]}`);
				if (e[key] < 0) found.push(`${e.type}.${key} < 0: ${e[key]}`);
			}
			if (e.duration <= 0) found.push(`${e.type} has no length`);
			const next = elements[i + 1];
			if (next && e.startTime + e.duration > next.startTime) {
				found.push(`${track.type} track: clips overlap by ${e.startTime + e.duration - next.startTime} ticks`);
			}
			if ((e.type === "video" || e.type === "audio") && typeof e.sourceDuration === "number") {
				const span = modules.retime.getSourceSpanAtClipTime({ clipTime: e.duration, retime: e.retime });
				const off = e.trimStart + span + e.trimEnd - e.sourceDuration;
				// One tick of rounding per cut, stretched by the speed.
				if (Math.abs(off) > 400) found.push(`${e.type} shows ${off} ticks more than its footage (rate ${e.retime?.rate ?? 1})`);
			}
		}
	}
	return found;
}

const clean = (value: unknown) => JSON.stringify(value, (key, v) => (key === "updatedAt" ? undefined : v));

function step(editor: Core, rand: () => number): string {
	const { TICKS } = modules;
	const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)];
	const tracks = editor.scenes.getActiveScene().tracks;
	const refs = allTracks(tracks).flatMap((t) => (t.elements as TimelineElement[]).map((e) => ({ trackId: t.id, elementId: e.id, e, t })));
	const total = editor.timeline.getTotalDuration();
	const at = (max: number) => Math.round((rand() * max) / 4000) * 4000 as MediaTime;
	const some = () => refs.filter(() => rand() < 0.4).map(({ trackId, elementId }) => ({ trackId, elementId }));
	const one = refs.length > 0 ? pick(refs) : null;
	const roll = rand();

	if (refs.length === 0 || roll < 0.14) {
		const asset = pick(ASSETS);
		const element =
			rand() < 0.25
				? modules.buildTextElement({ raw: { params: { content: "hi" } } as never, startTime: at(total + TICKS) })
				: modules.buildElementFromMedia({
						mediaId: asset.id,
						mediaType: asset.type,
						name: asset.name,
						duration: Math.round((asset.duration ?? 5) * TICKS) as MediaTime,
						startTime: at(total + TICKS),
					});
		editor.timeline.insertElement({ element, placement: { mode: "auto" } });
		return "insert";
	}
	if (!one) return "none";
	if (roll < 0.3) {
		const time = at(total);
		const retainSide = pick(["both", "both", "left", "right"] as const);
		editor.timeline.splitElements({ elements: rand() < 0.5 ? some() : [one], splitTime: time, retainSide });
		return `split ${retainSide}`;
	}
	if (roll < 0.36) {
		editor.timeline.deleteElements({ elements: [one] });
		return "delete";
	}
	if (roll < 0.42) {
		editor.timeline.duplicateElements({ elements: some() });
		return "duplicate";
	}
	if (roll < 0.5) {
		editor.selection.setSelectedElements({ elements: rand() < 0.5 ? some() : [one] });
		editor.clipboard.copy();
		editor.clipboard.paste({ time: at(total) });
		return "copy + paste";
	}
	if (roll < 0.56 && editor.timeline.isMainMagnetOn()) {
		const pictures = refs.filter(({ e }) => e.type === "video" || e.type === "image");
		if (pictures.length === 0) return "insert into main (none)";
		if (rand() < 0.3) {
			const asset = pick(ASSETS.filter((a) => a.type !== "audio"));
			editor.timeline.insertIntoMainTrack({
				time: at(total),
				element: modules.buildElementFromMedia({
					mediaId: asset.id,
					mediaType: asset.type,
					name: asset.name,
					duration: Math.round((asset.duration ?? 5) * TICKS) as MediaTime,
					startTime: 0 as MediaTime,
				}),
			});
			return "insert new into main";
		}
		const moving = [...new Set([pick(pictures).elementId, ...pictures.filter(() => rand() < 0.2).map((r) => r.elementId)])];
		editor.timeline.insertIntoMainTrack({ time: at(total), movingIds: moving });
		return "reorder main";
	}
	if (roll < 0.62) {
		const selection = rand() < 0.5 ? some() : [];
		if (!selection.some((s) => s.elementId === one.elementId)) selection.push({ trackId: one.trackId, elementId: one.elementId });
		const group = modules.groupMove.buildMoveGroup({ anchorRef: one, selectedElements: selection, tracks });
		if (!group) return "move (none)";
		const target =
			rand() < 0.6
				? { kind: "existingTrack" as const, anchorTargetTrackId: rand() < 0.5 ? one.trackId : pick(allTracks(tracks)).id }
				: {
						kind: "newTracks" as const,
						anchorInsertIndex: Math.floor(rand() * (allTracks(tracks).length + 1)),
						newTrackIds: group.members.map(() => crypto.randomUUID()),
					};
		const result = modules.groupMove.resolveGroupMove({ group, tracks, anchorStartTime: at(total), target });
		if (!result) return "move (refused)";
		editor.timeline.moveElements({ moves: result.moves, createTracks: result.createTracks });
		return `move ${target.kind}`;
	}
	if (roll < 0.74) {
		const side = pick(["left", "right"] as const);
		const selection = [{ trackId: one.trackId, elementId: one.elementId }, ...some().filter((s) => s.elementId !== one.elementId)];
		const isMainMagnetOn = editor.timeline.isMainMagnetOn();
		const members = modules.resizeController.buildResizeMembers({
			tracks,
			isMainMagnetOn,
			selectedElements: modules.resizeController.outermostPerTrack({ tracks, selection, dragged: one, side }),
		});
		const result = modules.resize.computeGroupResize({
			members,
			side,
			deltaTime: Math.round((rand() - 0.5) * 4 * TICKS) as MediaTime,
			fps: editor.project.getActive().settings.fps,
		});
		editor.timeline.updateElements({
			updates: (isMainMagnetOn
				? modules.resizeController.growInPlace({ updates: result.updates, members, side, mainTrackId: tracks.main.id })
				: result.updates
			).map(({ trackId, elementId, patch }) => ({ trackId, elementId, patch })),
		});
		return `trim ${side}`;
	}
	if (roll < 0.82) {
		if (one.e.type !== "video" && one.e.type !== "audio") return "speed (none)";
		editor.timeline.updateElementRetime({ trackId: one.trackId, elementId: one.elementId, retime: { rate: pick([0.25, 0.5, 0.73, 1, 1.3, 2, 4]) } });
		return "speed";
	}
	if (roll < 0.86) {
		const before = tracks;
		const start = one.e.startTime;
		const cutRanges = [0, 1, 2].map(() => {
			const a = start + rand() * one.e.duration;
			return [a, a + rand() * TICKS] as [number, number];
		});
		const result = modules.ranges.removeRanges(before, one.trackId, one.elementId, cutRanges.map(([a, b]) => [Math.round(a), Math.round(b)]));
		if (result.cuts > 0) editor.command.execute({ command: new modules.TracksSnapshotCommand({ before, after: result.tracks }) });
		return "smart cut";
	}
	if (roll < 0.88) {
		const result = modules.ranges.sequenceClip(tracks, one.trackId, one.elementId, [null, null, null]);
		if (result.added > 0) editor.command.execute({ command: new modules.TracksSnapshotCommand({ before: tracks, after: result.tracks }) });
		return "loop";
	}
	if (roll < 0.9) {
		editor.timeline.toggleSourceAudioSeparation({ trackId: one.trackId, elementId: one.elementId });
		return "separate sound";
	}
	if (roll < 0.95) {
		const n = 1 + Math.floor(rand() * 4);
		for (let i = 0; i < n; i++) editor.command.undo();
		const m = Math.floor(rand() * (n + 1));
		for (let i = 0; i < m; i++) editor.command.redo();
		return `undo ${n} redo ${m}`;
	}
	if (roll < 0.97) {
		if (rand() < 0.5) {
			editor.command.isMagnetEnabled = !editor.command.isMagnetEnabled;
			return `magnet ${editor.command.isMagnetEnabled}`;
		}
		editor.command.isRippleEnabled = !editor.command.isRippleEnabled;
		return `ripple ${editor.command.isRippleEnabled}`;
	}
	const scenes = editor.scenes.getScenes();
	if (scenes.length < 3 && rand() < 0.4) {
		const copyOf = rand() < 0.5 ? pick(scenes).id : undefined;
		void editor.scenes.createScene({ name: "Scene", copyOf });
		return copyOf ? "copy scene" : "new scene";
	}
	void editor.scenes.switchToScene({ sceneId: pick(scenes).id });
	return "switch scene";
}

describe("random editing", () => {
	const SEEDS = Number(process.env.FUZZ_SEEDS ?? 60);
	const STEPS = Number(process.env.FUZZ_STEPS ?? 60);
	test(`${SEEDS} sessions of ${STEPS} edits stay sound, undo and redo exactly`, () => {
		const quiet = console.error;
		console.error = () => undefined;
		const failures = new Map<string, string>();
		for (let seed = 1; seed <= SEEDS; seed++) {
			const editor = freshEditor();
			const rand = random(seed * 7919);
			const log: string[] = [];
			const start = clean(editor.scenes.getScenes());
			let broken = false;
			for (let i = 0; i < STEPS && !broken; i++) {
				try {
					log.push(step(editor, rand));
				} catch (error) {
					failures.set(`threw: ${(error as Error).message}`, `seed ${seed} step ${i} after ${log.slice(-3).join(" > ")}`);
					broken = true;
					break;
				}
				for (const scene of editor.scenes.getScenes()) {
					for (const p of problems(scene.tracks)) {
						const key = `${log[log.length - 1]}: ${p.replace(/-?[\d.]+ ticks/, "N ticks")}`;
						if (!failures.has(key)) failures.set(key, `seed ${seed} step ${i}: ${p} (ripple ${editor.command.isRippleEnabled}, magnet ${editor.command.isMagnetEnabled}) after ${log.slice(-4).join(" > ")}`);
						broken = true;
					}
				}
			}
			if (broken) continue;
			// Everything back, everything forward again.
			const end = clean(editor.scenes.getScenes());
			let undone = 0;
			while (editor.command.canUndo()) {
				editor.command.undo();
				undone++;
			}
			if (clean(editor.scenes.getScenes()) !== start) failures.set("undo everything doesn't give the start back", `seed ${seed}: ${log.join(" > ")}`);
			for (let i = 0; i < undone; i++) editor.command.redo();
			if (clean(editor.scenes.getScenes()) !== end) failures.set("redo everything doesn't give the end back", `seed ${seed}: ${log.join(" > ")}`);
		}
		console.error = quiet;
		if (failures.size > 0) console.log([...failures].map(([k, v]) => `✗ ${k}\n    ${v}`).join("\n"));
		expect([...failures.keys()]).toEqual([]);
	}, 120_000);
});

describe("the project's frame", () => {
	const addFirst = (editor: Core, id: string) => {
		const asset = ASSETS.find((a) => a.id === id) as MediaAsset;
		editor.timeline.insertElement({
			element: modules.buildElementFromMedia({
				mediaId: asset.id,
				mediaType: asset.type as "video" | "image",
				name: asset.name,
				duration: (3 * modules.TICKS) as MediaTime,
				startTime: 0 as MediaTime,
			}),
			placement: { mode: "auto" },
		});
	};
	const shape = (editor: Core) => {
		const { width, height } = editor.project.getActive().settings.canvasSize;
		return width > height ? "wide" : width < height ? "tall" : "square";
	};

	test("the first clip sets it when nobody has", () => {
		const editor = freshEditor();
		addFirst(editor, "v2");
		expect(shape(editor)).toBe("tall");
	});

	test("a frame someone chose, anywhere, survives the first clip", async () => {
		const editor = freshEditor();
		await editor.project.updateSettings({ settings: { canvasSize: { width: 1080, height: 1080 } } });
		addFirst(editor, "v2");
		expect(shape(editor)).toBe("square");
		editor.command.undo();
		addFirst(editor, "v1");
		expect(shape(editor)).toBe("square");
	});

	test("undoing the choice lets the first clip set it again", async () => {
		const editor = freshEditor();
		await editor.project.updateSettings({ settings: { canvasSize: { width: 1080, height: 1080 } } });
		editor.command.undo();
		expect(shape(editor)).toBe("wide");
		addFirst(editor, "v2");
		expect(shape(editor)).toBe("tall");
	});
});
