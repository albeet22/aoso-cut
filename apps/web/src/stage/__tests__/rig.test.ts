import { describe, expect, test } from "bun:test";
import { CAMERA } from "@/stage/camera";
import { relinkCopies } from "@/stage/copies";
import { linkPatch, possibleCarriers } from "@/stage/link";
import { flatTransform, project } from "@/stage/matrix";
import { placeLayer } from "@/stage/place";
import { buildRigs, seenThrough, viewAt } from "@/stage/rig";
import type { SceneTracks, TimelineElement, VisualElement } from "@/timeline";
import { TICKS_PER_SECOND } from "@/wasm";

const T = TICKS_PER_SECOND;
const frame = { width: 1920, height: 1080 };
const transform = (x: number, y: number, scale = 1, rotate = 0) => ({
	"transform.positionX": x,
	"transform.positionY": y,
	"transform.scaleX": scale,
	"transform.scaleY": scale,
	"transform.rotate": rotate,
});
const picture = (id: string, params: object, more: object = {}) =>
	({ id, type: "image", name: id, mediaId: "m", startTime: 0, duration: 4 * T, trimStart: 0, trimEnd: 0, params, ...more }) as unknown as VisualElement;
const scene = (over: TimelineElement[][], main: TimelineElement[] = []) =>
	({
		overlay: over.map((elements, i) => ({ id: `o${i}`, type: elements[0]?.type === "effect" ? "effect" : "video", name: "", elements, hidden: false })),
		main: { id: "main", type: "video", name: "", elements: main, hidden: false, muted: false },
		audio: [],
	}) as unknown as SceneTracks;
const seen = (tracks: SceneTracks, id: string, time = 0) => {
	const upwards = [...tracks.overlay, tracks.main].reverse();
	const index = upwards.findIndex((track) => track.elements.some((element) => element.id === id));
	const element = upwards[index].elements.find((candidate) => candidate.id === id) as VisualElement;
	const p = element.params as Record<string, number>;
	const own = {
		position: { x: p["transform.positionX"], y: p["transform.positionY"] },
		scaleX: p["transform.scaleX"],
		scaleY: p["transform.scaleY"],
		rotate: p["transform.rotate"],
	};
	return seenThrough(viewAt(buildRigs(upwards)(element, index), time, frame), own, frame);
};

describe("clips that carry others", () => {
	const parent = picture("parent", transform(100, 0, 0.5, 0));
	const child = picture("child", transform(300, 0, 1, 0));

	test("joining moves nothing; afterwards the clip goes along", () => {
		const tracks = scene([[child], [parent]]);
		const { link } = linkPatch({ tracks, element: child, to: parent, time: 0, frame });
		const joined = picture("child", child.params, { link });
		expect(flatTransform(seen(scene([[joined], [parent]]), "child"), frame)?.position.x).toBeCloseTo(300);
		// The parent grows to twice its size and turns a quarter: so does the child, around it.
		const grown = picture("parent", transform(100, 0, 1, 90));
		const now = flatTransform(seen(scene([[joined], [grown]]), "child"), frame);
		expect(now?.scaleX).toBeCloseTo(2);
		expect(now?.rotate).toBeCloseTo(90);
		expect(now?.position.x).toBeCloseTo(100);
		expect(now?.position.y).toBeCloseTo(400);
	});

	test("parting leaves it where it is", () => {
		const { link } = linkPatch({ tracks: scene([[child], [parent]]), element: child, to: parent, time: 0, frame });
		const joined = picture("child", child.params, { link });
		const grown = picture("parent", transform(100, 0, 1, 90));
		const patch = linkPatch({ tracks: scene([[joined], [grown]]), element: joined, to: null, time: 0, frame });
		expect(patch.link).toBeUndefined();
		expect(patch.params?.["transform.positionY"]).toBeCloseTo(400);
		expect(patch.params?.["transform.rotate"]).toBeCloseTo(90);
	});

	test("a clip never ends up carrying itself", () => {
		const a = picture("a", transform(0, 0));
		const b = picture("b", transform(0, 0), { link: { to: "a", at: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] } });
		expect(possibleCarriers(scene([[a], [b]]), a).map((clip) => clip.id)).toEqual([]);
		expect(possibleCarriers(scene([[a], [b]]), b).map((clip) => clip.id)).toEqual(["a"]);
		// Even in a damaged project it does not go round for ever.
		const damaged = picture("a", transform(0, 0), { link: { to: "b", at: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] } });
		expect(seen(scene([[damaged], [b]]), "a")).toHaveLength(9);
	});

	test("a link to a clip that is gone does nothing", () => {
		const lost = picture("child", transform(50, 60), { link: { to: "gone", at: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] } });
		expect(flatTransform(seen(scene([[lost]]), "child"), frame)?.position).toEqual({ x: 50, y: 60 });
	});
});

describe("the camera", () => {
	const camera = (params: object, more: object = {}) =>
		({ id: "cam", type: "effect", effectType: CAMERA, name: "", startTime: T, duration: T, params, ...more }) as unknown as TimelineElement;
	const clip = picture("clip", transform(0, 0));

	test("looks at what is below it, while it lasts", () => {
		const tracks = scene([[camera({ "camera.zoom": 2, "camera.x": 100 })], [clip]]);
		expect(flatTransform(seen(tracks, "clip", 1.5 * T), frame)).toMatchObject({ scaleX: 2, position: { x: -200, y: 0 } });
		expect(flatTransform(seen(tracks, "clip", 0), frame)?.scaleX).toBe(1);
		expect(flatTransform(seen(scene([[clip], [camera({ "camera.zoom": 2 })]]), "clip", 1.5 * T), frame)?.scaleX).toBe(1);
	});

	test("circles round what it looks at", () => {
		const tracks = scene([[camera({ "camera.turnY": 30 })], [clip]]);
		const h = seen(tracks, "clip", 1.5 * T);
		expect(project(h, 0, 0)?.x).toBeCloseTo(960);
		expect(project(h, 0, 0)?.away).toBeCloseTo(1);
		expect(flatTransform(h, frame)).toBeNull();
	});
});

describe("placing a layer", () => {
	const own = { scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 };
	const base = { rig: undefined, own, motionBlur: 0, time: 0, frameTicks: T / 30, frame, plane: { width: 400, height: 300 } };

	test("a plain layer is left alone", () => {
		expect(placeLayer({ ...base, transformAt: () => own })).toBeUndefined();
	});

	test("motion blur only while something moves", () => {
		expect(placeLayer({ ...base, motionBlur: 1, transformAt: () => own })?.flight).toBeUndefined();
		const moving = (time: number) => ({ ...own, position: { x: (time / T) * 900, y: 0 } });
		const flight = placeLayer({ ...base, motionBlur: 1, transformAt: moving })?.flight;
		const ends = [flight?.flight[0], flight?.flight.at(-1)].map((h) => project(h ?? [], 0, 0)?.x ?? 0);
		expect(ends[1] - ends[0]).toBeCloseTo(30);
		expect(flight?.looks).toBe(25);
	});

	test("a shake that ends where it began still blurs", () => {
		const shaking = (time: number) => ({ ...own, position: { x: Math.abs(time) < 1 ? 0 : 20, y: 0 } });
		expect(placeLayer({ ...base, motionBlur: 1, transformAt: shaking })?.flight?.looks).toBeGreaterThan(1);
	});

	test("nothing behind the viewer", () => {
		expect(placeLayer({ ...base, own: { ...own, depth: -9000 }, transformAt: () => own })).toBeNull();
	});
});

describe("clips that are cut and copied", () => {
	const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
	test("every piece of a cut clip goes on carrying", () => {
		const child = picture("child", transform(0, 0), { link: { to: "parent", at: I } });
		const first = picture("parent", transform(10, 0), { duration: T });
		const second = picture("piece", transform(500, 0), { startTime: T, duration: T, pieceOf: "parent" });
		const tracks = scene([[child], [first, second]]);
		const at = (seconds: number) => flatTransform(seen(tracks, "child", seconds * T), frame)?.position.x;
		expect([at(0.5), at(1.5), at(3)]).toEqual([10, 500, 500]);
		// Even when the first piece is thrown away.
		expect(flatTransform(seen(scene([[child], [second]]), "child", 0), frame)?.position.x).toBe(500);
		expect(possibleCarriers(tracks, child)).toHaveLength(1);
	});

	test("copies made together hang on each other", () => {
		const link = { to: "parent", at: I };
		const matte = { by: "other", from: "shape" as const };
		const tracks = scene([[picture("child2", {}, { link, matte })], [picture("parent2", {}, { pieceOf: "older" })], [picture("child", {}, { link })]]);
		const fixed = relinkCopies(tracks, new Map([["child", "child2"], ["parent", "parent2"]]));
		const find = (id: string) => fixed.overlay.flatMap((track) => track.elements as TimelineElement[]).find((element) => element.id === id);
		expect(find("child2")?.link?.to).toBe("parent2");
		expect(find("child2")?.matte?.by).toBe("other");
		expect(find("parent2")?.pieceOf).toBeUndefined();
		expect(find("child")?.link?.to).toBe("parent");
	});
});
