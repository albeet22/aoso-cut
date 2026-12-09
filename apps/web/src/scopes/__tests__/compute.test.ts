import { describe, expect, test } from "bun:test";
import { histogram, vectorscope, waveform } from "../compute";

function fill(n: number, rgb: [number, number, number]): Uint8ClampedArray {
	const px = new Uint8ClampedArray(n * 4);
	for (let i = 0; i < px.length; i += 4) px.set([...rgb, 255], i);
	return px;
}

describe("scopes", () => {
	test("histogram counts", () => {
		const h = histogram(fill(10, [255, 0, 0]));
		expect(h.r[255]).toBe(10);
		expect(h.g[0]).toBe(10);
		expect(h.luma[54]).toBe(10);
	});

	test("waveform puts white at the top", () => {
		const w = waveform(fill(4, [255, 255, 255]), 2, 2, 2, 11);
		expect(w[0]).toBe(2);
		expect(w[1]).toBe(2);
	});

	test("grey sits in the vectorscope centre, red up and left", () => {
		const grey = vectorscope(fill(5, [128, 128, 128]), 65);
		expect(grey[32 * 65 + 32]).toBe(5);
		const red = vectorscope(fill(1, [255, 0, 0]), 65);
		const index = red.findIndex((v) => v > 0);
		expect(Math.floor(index / 65)).toBeLessThan(32);
		expect(index % 65).toBeLessThan(32);
	});
});
