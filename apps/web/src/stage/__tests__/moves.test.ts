import { describe, expect, test } from "bun:test";
import { translateString } from "@/i18n/translate-dom";
import { MOTION_PRESETS } from "@/motion/definitions";
import { cameraPoseAt, CAMERA_PARAMS, isFilling, lensOf } from "@/stage/camera";
import { depthPatch, depthsFor } from "@/stage/depths";
import { flatTransform, isSeenFromBehind, multiply, onScreen, placementOf, project, viewOf } from "@/stage/matrix";
import { CAMERA_MOVES, cameraMove, MOVE_GROUPS } from "@/stage/moves";
import type { VisualElement } from "@/timeline";
import { SPACE_TRANSITIONS } from "@/transitions/space-definitions";
import { isTurned, withFrame } from "@/transitions/apply";

const frame = { width: 1080, height: 1920 };
const duration = 480000;
const isArabic = (text: string) => /[\u0600-\u06ff]/.test(translateString(text) ?? "");

describe("camera moves", () => {
	test("each has its own name in both languages, and settings that exist", () => {
		expect(new Set(CAMERA_MOVES.map((move) => move.id)).size).toBe(CAMERA_MOVES.length);
		const known = new Set(CAMERA_PARAMS.map((param) => param.key));
		for (const move of CAMERA_MOVES) {
			expect([move.name, isArabic(move.name)]).toEqual([move.name, true]);
			for (const name of Object.keys(cameraMove({ move, duration, frame }).params)) expect(known.has(name)).toBe(true);
		}
		for (const { title } of MOVE_GROUPS) expect([title, isArabic(title)]).toEqual([title, true]);
	});

	test("a clip in front of it stays in sight all along", () => {
		const layer = placementOf({ scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 });
		for (const move of CAMERA_MOVES) {
			const camera = { startTime: 0, duration, ...cameraMove({ move, duration, frame }) };
			for (let i = 0; i <= 20; i++) {
				const pose = cameraPoseAt(camera, (i / 20) * duration, frame);
				const seen = project(onScreen({ placement: multiply(viewOf(pose), layer), frame, zoom: pose.zoom }), 0, 0);
				expect([move.id, seen !== null && Math.abs(seen.x - 540) < 540 && Math.abs(seen.y - 960) < 960]).toEqual([move.id, true]);
			}
		}
	});

	test("a hand shakes, but gently and the same every time", () => {
		const camera = { startTime: 0, duration, params: { "camera.shake": 1 } };
		const xs = Array.from({ length: 60 }, (_, i) => cameraPoseAt(camera, (i / 60) * duration, frame).x);
		expect(Math.max(...xs.map(Math.abs))).toBeLessThan(1920 * 0.02 + 1e-9);
		expect(new Set(xs.map((x) => x.toFixed(2))).size).toBeGreaterThan(20);
		expect(cameraPoseAt(camera, 1000, frame)).toEqual(cameraPoseAt(camera, 1000, frame));
	});

	test("what is in focus is sharp, and empty edges are filled unless told not to", () => {
		const pose = cameraPoseAt({ startTime: 0, duration, params: { "camera.blur": 0.5, "camera.focus": 500 } }, 0, frame);
		expect(lensOf(pose, frame)?.sharp).toBeCloseTo(1 / (1 + 500 / (1.4 * 1920)));
		expect(lensOf({ ...pose, blur: 0 }, frame)).toBeUndefined();
		const rig = (params: object) => ({ cameras: [{ startTime: 0, duration, params: params as never }] });
		expect([isFilling(rig({}), 5), isFilling(rig({ "camera.fill": false }), 5), isFilling(rig({}), duration + 1)]).toEqual([true, false, false]);
	});
});

describe("layers at different depths", () => {
	test("look the same until the camera moves", () => {
		const depths = depthsFor(3, frame);
		expect(depths[0]).toBeGreaterThan(0);
		expect(depths[1]).toBe(0);
		const params = { "transform.positionX": 120, "transform.positionY": -40, "transform.scaleX": 0.5, "transform.scaleY": 0.5 };
		const patch = depthPatch({ params } as unknown as VisualElement, depths[0], frame).params as Record<string, number>;
		const flat = flatTransform(
			onScreen({
				placement: placementOf({ scaleX: patch["transform.scaleX"], scaleY: patch["transform.scaleY"], rotate: 0, position: { x: patch["transform.positionX"], y: patch["transform.positionY"] }, depth: patch["transform.depth"] }),
				frame,
			}),
			frame,
		);
		expect(flat?.scaleX).toBeCloseTo(0.5);
		expect(flat?.position.x).toBeCloseTo(120);
	});
});

describe("3D transitions and animations", () => {
	const plain = { scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 };
	test("have Arabic names, start with the old clip whole and end with the new one", () => {
		for (const { id, name, outgoing, incoming } of SPACE_TRANSITIONS) {
			expect([name, isArabic(name)]).toEqual([name, true]);
			for (const side of [outgoing(0), incoming(1)]) {
				const at = withFrame({ transform: plain, frame: side, ...frame });
				expect([id, Math.abs(at.turnX ?? 0) % 360 < 1e-6, Math.abs(at.turnY ?? 0) % 360 < 1e-6, Math.abs(at.depth ?? 0) < 1e-6]).toEqual([id, true, true, true]);
				expect(at.position.x).toBeCloseTo(0);
				expect(side.opacity ?? 1).toBe(1);
			}
			expect([id, [0.2, 0.5, 0.8].some((p) => isTurned(outgoing(p)) || isTurned(incoming(p)))]).toEqual([id, true]);
		}
		for (const { id, name } of MOTION_PRESETS) if (id.includes("3d-")) expect([name, isArabic(name)]).toEqual([name, true]);
	});

	test("two sides of a cube meet in one edge, and only the near ones are seen", () => {
		const cube = SPACE_TRANSITIONS.find(({ id }) => id === "space-cube-left");
		if (!cube) throw new Error("no cube");
		const wide = { width: 1920, height: 1080 };
		const side = (at: ReturnType<typeof cube.outgoing>) => onScreen({ placement: placementOf(withFrame({ transform: plain, frame: at, ...wide })), frame: wide });
		for (const p of [0.35, 0.5, 0.65]) {
			const right = project(side(cube.outgoing(p)), 960, 0);
			const left = project(side(cube.incoming(p)), -960, 0);
			expect(right?.x).toBeCloseTo(left?.x ?? Number.NaN);
			expect(right?.away).toBeCloseTo(left?.away ?? Number.NaN);
		}
		expect(isSeenFromBehind(side(cube.incoming(0.05)), false)).toBe(true);
		expect(isSeenFromBehind(side(cube.incoming(0.95)), false)).toBe(false);
	});
});
