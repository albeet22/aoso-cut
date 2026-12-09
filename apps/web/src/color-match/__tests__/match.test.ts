import { describe, expect, test } from "bun:test";
import { addPixels, emptyHistograms, mapToCurve, matchChannel, matchCurves } from "../match";

function image(r: number, g: number, b: number, spread = 30, n = 4000) {
	const data = new Uint8ClampedArray(n * 4);
	for (let i = 0; i < n; i++) {
		const t = (i / n - 0.5) * 2 * spread;
		data[i * 4] = r + t;
		data[i * 4 + 1] = g + t;
		data[i * 4 + 2] = b + t;
		data[i * 4 + 3] = 255;
	}
	const h = emptyHistograms();
	addPixels(h, data);
	return h;
}

describe("colour match", () => {
	test("identical pictures give straight curves", () => {
		const a = image(120, 120, 120);
		const curves = matchCurves(a, a);
		for (const p of curves.red ?? []) expect(Math.abs(p.y - p.x)).toBeLessThan(0.06);
	});

	test("a dark, blue picture is lifted and warmed toward a warm reference", () => {
		const cool = image(60, 70, 120);
		const warm = image(160, 120, 80);
		const map = matchChannel(cool[0], warm[0]);
		expect(map[60]).toBeGreaterThan(130);
		const curves = matchCurves(cool, warm);
		const at = (pts: Array<{ x: number; y: number }>, x: number) => pts.find((p) => Math.abs(p.x - x) < 0.01)!.y;
		expect(at(curves.red!, 0.25)).toBeGreaterThan(0.25);
		expect(at(curves.blue!, 0.5)).toBeLessThan(0.5);
	});

	test("curves stay rising and bounded; strength 0 changes nothing", () => {
		const map = new Float64Array(256).map((_, i) => 255 - i);
		const pts = mapToCurve(map, 1);
		for (let i = 1; i < pts.length; i++) expect(pts[i].y).toBeGreaterThan(pts[i - 1].y);
		for (const p of pts) expect(Math.abs(p.y - p.x)).toBeLessThanOrEqual(0.351);
		for (const p of mapToCurve(map, 0)) expect(Math.abs(p.y - p.x)).toBeLessThan(0.006);
	});
});
