import { describe, expect, test } from "bun:test";
import { groupWords, isInventedText } from "./group";
import { planWindows } from "./windows";

const w = (text: string, start: number, end: number) => ({ text, start, end });

describe("groupWords", () => {
	const words = [w(" مرحبا", 0, 0.4), w(" بكم", 0.45, 0.8), w(" في", 0.85, 1), w(" القناة.", 1.05, 1.5), w(" اليوم", 3, 3.4), w(" نتعلم", 3.45, 3.9)];
	test("three words per caption (a sentence end joins in), breaking at long pauses", () => {
		const chunks = groupWords(words, 3);
		expect(chunks.map((c) => c.text)).toEqual(["مرحبا بكم في القناة.", "اليوم نتعلم"]);
		expect(chunks[1].startTime).toBe(3);
	});
	test("one word each, never overlapping", () => {
		const chunks = groupWords([w("a", 0, 1), w("b", 0.5, 1.2)], 1);
		expect(chunks[0].startTime + chunks[0].duration).toBeLessThanOrEqual(chunks[1].startTime);
	});
	test("a sentence stays together up to 7 words", () => {
		expect(groupWords(words.slice(0, 4), "sentence").map((c) => c.text)).toEqual(["مرحبا بكم في القناة."]);
	});
});

describe("invented phrases", () => {
	test("known music hallucinations are spotted", () => {
		expect(isInventedText(" ترجمة نانسي قنقر")).toBe(true);
		expect(isInventedText("Thanks for watching!")).toBe(true);
		expect(isInventedText("مرحبا بكم في القناة")).toBe(false);
	});
});

describe("planWindows", () => {
	test("long sound is cut into windows under 30 s at a quiet moment; silence is skipped", () => {
		const rate = 1000;
		const audio = new Float32Array(70 * rate);
		for (let i = 0; i < audio.length; i++) audio[i] = 0.2 * Math.sin(i);
		audio.fill(0, 25 * rate, 25.3 * rate); // a pause at 25 s
		audio.fill(0, 50 * rate, 70 * rate); // silence at the end
		const windows = planWindows(audio, rate);
		expect(windows[0].end / rate).toBeGreaterThan(25);
		expect(windows[0].end / rate).toBeLessThan(25.3);
		for (const win of windows) expect((win.end - win.start) / rate).toBeLessThanOrEqual(29.5);
		expect(windows.at(-1)!.end / rate).toBeLessThanOrEqual(55);
	});
});

describe("no lonely last word", () => {
	test("a sentence's last word joins the caption before it", () => {
		const words = [w("Welcome", 0, 0.3), w("to", 0.3, 0.4), w("the", 0.4, 0.5), w("editor.", 0.5, 0.9), w("Today", 1, 1.2)];
		expect(groupWords(words, 3).map((c) => c.text)).toEqual(["Welcome to the editor.", "Today"]);
	});
});
