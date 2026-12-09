import { describe, expect, test } from "bun:test";
import { analyzeSpectrum } from "../spectrum";
import { setSpectrum, spectrumAt } from "../spectrum-store";

function tone(hz: number, seconds: number, rate = 24000, from = 0) {
	const out = new Float32Array(Math.round(seconds * rate));
	for (let i = Math.round(from * rate); i < out.length; i++) out[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / rate);
	return out;
}

describe("audio spectrum", () => {
	test("a low tone lights low bands, a high tone high bands", () => {
		const low = analyzeSpectrum(tone(100, 1), 24000, { bands: 16 });
		const high = analyzeSpectrum(tone(5000, 1), 24000, { bands: 16 });
		const frame = 15;
		const lowBands = Array.from(low.values.slice(frame * 16, frame * 16 + 16));
		const highBands = Array.from(high.values.slice(frame * 16, frame * 16 + 16));
		const peak = (a: number[]) => a.indexOf(Math.max(...a));
		expect(peak(lowBands)).toBeLessThan(5);
		expect(peak(highBands)).toBeGreaterThan(10);
	});

	test("silence then sound", () => {
		const s = analyzeSpectrum(tone(440, 2, 24000, 1), 24000, { bands: 8 });
		setSpectrum("t", s);
		const quiet = spectrumAt(0.5, 4);
		const loud = spectrumAt(1.5, 4);
		expect(Math.max(...quiet)).toBe(0);
		expect(Math.max(...loud)).toBeGreaterThan(0.5);
		setSpectrum("", null);
		expect(Math.max(...spectrumAt(1.5, 4))).toBe(0);
	});
});
