import { describe, expect, test } from "bun:test";
import {
	type CameraPose,
	flatTransform,
	invert,
	invertHomography,
	multiply,
	onScreen,
	placementOf,
	project,
	slopeAt,
	UNMOVED,
	viewOf,
} from "@/stage/matrix";

const frame = { width: 1080, height: 1920 };
const flat = { scaleX: 1.5, scaleY: 0.5, position: { x: 40, y: -70 }, rotate: 30 };
const still: CameraPose = { x: 0, y: 0, dolly: 0, zoom: 1, roll: 0, turnX: 0, turnY: 0, focus: 0, blur: 0 };
const close = (a: readonly number[], b: readonly number[]) => a.forEach((value, i) => expect(value).toBeCloseTo(b[i], 6));

describe("the space layers stand in", () => {
	test("a layer that is not turned lands where its plain transform puts it", () => {
		const h = onScreen({ placement: placementOf(flat), frame });
		const at = project(h, 100, 20);
		const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
		expect(at?.x).toBeCloseTo(540 + 40 + 150 * c - 10 * s);
		expect(at?.y).toBeCloseTo(960 - 70 + 150 * s + 10 * c);
		expect(at?.away).toBe(1);
	});

	test("there and back again", () => {
		const m = placementOf({ ...flat, turnX: 25, turnY: -40, depth: 300 });
		close(multiply(m, invert(m) ?? []), UNMOVED);
		const h = onScreen({ placement: m, frame });
		const back = invertHomography(h) ?? [];
		const at = project(h, -30, 55);
		const w = back[6] * (at?.x ?? 0) + back[7] * (at?.y ?? 0) + back[8];
		expect((back[0] * (at?.x ?? 0) + back[1] * (at?.y ?? 0) + back[2]) / w).toBeCloseTo(-30);
		// Above zero in front of the viewer, and one over the distance.
		expect(w).toBeCloseTo(1 / (at?.away ?? 0));
		expect(invert(placementOf({ ...flat, scaleX: 0 }))).toBeNull();
	});

	test("turned to the right the right edge is farther; turned up the top edge is", () => {
		const plain = { scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 };
		const right = onScreen({ placement: placementOf({ ...plain, turnY: 40 }), frame });
		expect(project(right, 300, 0)?.away).toBeGreaterThan(1);
		expect(project(right, -300, 0)?.away).toBeLessThan(1);
		const up = onScreen({ placement: placementOf({ ...plain, turnX: 40 }), frame });
		expect(project(up, 0, -300)?.away).toBeGreaterThan(1);
	});

	test("farther layers look smaller, and move less when the camera does", () => {
		const place = (depth: number, camera: Partial<CameraPose>) => {
			const layer = placementOf({ scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0, depth });
			const h = onScreen({ placement: multiply(viewOf({ ...still, ...camera }), layer), frame, zoom: camera.zoom });
			return { middle: project(h, 0, 0)?.x ?? 0, width: slopeAt(h, 0, 0)?.[0] ?? 0 };
		};
		expect(place(1000, {}).width).toBeLessThan(1);
		expect(place(0, { x: 100 }).middle).toBeCloseTo(440);
		expect(place(1000, { x: 100 }).middle).toBeGreaterThan(440);
		expect(place(0, { dolly: 500 }).width).toBeGreaterThan(1);
		expect(place(0, { zoom: 2 }).width).toBeCloseTo(2);
	});

	test("what stands behind the viewer is not there", () => {
		const h = onScreen({ placement: placementOf({ ...flat, depth: -4000 }), frame });
		expect(project(h, 0, 0)).toBeNull();
	});

	test("a layer seen from the front is a plain transform again", () => {
		const seen = (m: readonly number[]) => flatTransform(onScreen({ placement: m, frame }), frame);
		const child = placementOf({ scaleX: 1, scaleY: 1, position: { x: 50, y: 0 }, rotate: 10 });
		const parent = placementOf({ scaleX: 2, scaleY: 2, position: { x: 5, y: 7 }, rotate: 20 });
		const both = seen(multiply(parent, child));
		expect(both?.rotate).toBeCloseTo(30);
		expect(both?.scaleX).toBeCloseTo(2);
		expect(both?.position.x).toBeCloseTo(5 + 100 * Math.cos(Math.PI / 9));
		expect(seen(placementOf({ ...flat, scaleY: -0.5 }))?.scaleY).toBeCloseTo(-0.5);
		// Farther back it is only smaller, and nearer the middle.
		const far = seen(placementOf({ ...flat, depth: 1.4 * 1920 }));
		expect(far?.scaleX).toBeCloseTo(0.75);
		expect(far?.position.x).toBeCloseTo(20);
		expect(seen(placementOf({ ...flat, turnY: 5 }))).toBeNull();
		// Stretched one way and then turned: sheared, so it needs the full treatment.
		expect(seen(multiply(placementOf({ ...flat, rotate: 0, scaleX: 2 }), child))).toBeNull();
	});
});
