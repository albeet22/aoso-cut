// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { GROUP, halfToFloat, readVoice, soundsRight, unpackWeights } from "./pack";
import { speechCaptions, speechFileName } from "./place";
import { SENTENCE_GAP, joinSentences } from "./speak";
import { detectTtsLanguage, prepareText, splitSentences, textToIds } from "./text";

/** Float to IEEE half bits (round to nearest), for building test packs. */
function toHalf(value: number): number {
	const f = new Float32Array([value]);
	const x = new Uint32Array(f.buffer)[0];
	const sign = (x >>> 16) & 0x8000;
	const exp = ((x >>> 23) & 0xff) - 127 + 15;
	const mant = x & 0x7fffff;
	if (exp <= 0) return sign;
	if (exp >= 31) return sign | 0x7c00;
	let half = sign | (exp << 10) | (mant >> 13);
	if (mant & 0x1000) half++;
	return half;
}

describe("unpacking the voice model", () => {
	test("half floats", () => {
		expect(halfToFloat(0x3c00)).toBe(1);
		expect(halfToFloat(0xc000)).toBe(-2);
		expect(halfToFloat(0x3555)).toBeCloseTo(0.33325, 4);
		expect(halfToFloat(0)).toBe(0);
		expect(halfToFloat(0x7c00)).toBe(Number.POSITIVE_INFINITY);
	});

	test("16-bit and 8-bit weights come back close to the originals, in place", () => {
		const a = Array.from({ length: 10 }, (_, i) => (i - 5) / 7);
		const b = Array.from({ length: 150 }, (_, i) => Math.sin(i) * (i < 64 ? 0.01 : 3));
		const pack = new Uint8Array(4096);
		const view = new DataView(pack.buffer);
		// a as f16 at pack offset 0
		a.forEach((v, i) => view.setUint16(i * 2, toHalf(v), true));
		// b as q8 at pack offset 32, scales after it
		const groups = Math.ceil(b.length / GROUP);
		const scaleAt = 32 + 152;
		for (let g = 0; g < groups; g++) {
			const part = b.slice(g * GROUP, (g + 1) * GROUP);
			const scale = halfToFloat(toHalf(Math.max(...part.map(Math.abs)) / 127));
			view.setUint16(scaleAt + g * 2, toHalf(scale), true);
			part.forEach((v, i) => view.setInt8(32 + g * GROUP + i, Math.round(v / scale)));
		}
		const out = unpackWeights(
			{
				binBytes: 64 + 640,
				tensors: [
					{ o: 0, n: a.length, e: "f16", p: 0 },
					{ o: 64, n: b.length, e: "q8", p: 32, s: scaleAt },
				],
			},
			pack,
		);
		const w = new Float32Array(out.buffer);
		a.forEach((v, i) => expect(w[i]).toBeCloseTo(v, 3));
		expect(w[10]).toBe(0); // padding stays empty
		b.forEach((v, i) => expect(Math.abs(w[16 + i] - v)).toBeLessThan(Math.abs(v) < 0.02 ? 0.0002 : 0.02));
	});

	test("voices are read from their offsets", () => {
		const data = new Uint8Array(new Float32Array([1, 2, 3, 4, 5]).buffer);
		const voice = readVoice(
			{ id: "F1", style_ttl: { dims: [1, 1, 3], offset: 0, count: 3 }, style_dp: { dims: [1, 1, 2], offset: 12, count: 2 } },
			data,
		);
		expect(Array.from(voice.ttl)).toEqual([1, 2, 3]);
		expect(Array.from(voice.dp)).toEqual([4, 5]);
	});

	test("broken sound from the graphics card is noticed", () => {
		const speech = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 10) * 0.2);
		expect(soundsRight(speech)).toBe(true);
		expect(soundsRight(new Float32Array(4000))).toBe(false);
		expect(soundsRight(Float32Array.from([0.1, Number.NaN, 0.1]))).toBe(false);
		expect(soundsRight(new Float32Array(4000).fill(0.9))).toBe(false);
	});
});

describe("text for the voice", () => {
	test("language from the letters", () => {
		expect(detectTtsLanguage("مرحبا بكم Hello")).toBe("ar");
		expect(detectTtsLanguage("Hello there")).toBe("en");
		expect(detectTtsLanguage("Привет мир")).toBe("ru");
		expect(detectTtsLanguage("")).toBe("en");
	});

	test("clean-up: tags, a final stop, Arabic punctuation the model lacks", () => {
		expect(prepareText("Hello  world", "en")).toBe("<en>Hello world.</en>");
		expect(prepareText("كيف حالك؟", "ar")).toBe(`<ar>${"كيف حالك؟".normalize("NFKD")}</ar>`);
		const t = prepareText("أولاً؛ ثانياً… «مرحبا» 😀", "ar");
		expect(t).not.toContain("؛");
		expect(t).not.toContain("…");
		expect(t).not.toContain("😀");
		expect(t).toContain('"');
		expect(prepareText("۱۲", "ar")).toBe("<ar>١٢.</ar>");
	});

	test("sentences: Arabic and Latin stops, lines, long sentences", () => {
		expect(splitSentences("مرحبا بكم. كيف حالكم؟ أنا بخير!\nسطر جديد")).toEqual(["مرحبا بكم.", "كيف حالكم؟", "أنا بخير!", "سطر جديد"]);
		const long = Array.from({ length: 80 }, (_, i) => `كلمة${i}`).join(" ");
		const parts = splitSentences(long, 120);
		expect(parts.length).toBeGreaterThan(3);
		for (const p of parts) expect(p.length).toBeLessThanOrEqual(120);
		expect(parts.join(" ")).toBe(long);
		expect(splitSentences("  \n\n ")).toEqual([]);
	});

	test("letters the model doesn't know are left out", () => {
		const indexer = new Array(200).fill(-1);
		indexer[97] = 5; // a
		indexer[60] = 1; // <
		expect(Array.from(textToIds("a<b", indexer), Number)).toEqual([5, 1]);
	});
});

describe("placing the speech", () => {
	test("sentences are joined with a gap and timed", () => {
		const rate = 1000;
		const speech = joinSentences(
			[
				{ text: "one", audio: new Float32Array(500).fill(0.1) },
				{ text: "", audio: new Float32Array(0) },
				{ text: "two", audio: new Float32Array(1000).fill(0.2) },
			],
			rate,
		);
		expect(speech.sentences).toEqual([
			{ text: "one", start: 0, end: 0.5 },
			{ text: "two", start: 0.5 + SENTENCE_GAP, end: 1.5 + SENTENCE_GAP },
		]);
		expect(speech.seconds).toBeCloseTo(1.5 + SENTENCE_GAP, 5);
		expect(speech.audio[600]).toBe(0);
		expect(speech.audio[900]).toBeCloseTo(0.2, 5);
	});

	test("captions follow the sentences, long ones in two", () => {
		const words = Array.from({ length: 16 }, (_, i) => `w${i}`).join(" ");
		const cues = speechCaptions(
			{
				audio: new Float32Array(0),
				sampleRate: 1,
				seconds: 6,
				sentences: [
					{ text: "Hello there.", start: 0, end: 1 },
					{ text: words, start: 1.3, end: 5.3 },
				],
			},
			10,
		);
		expect(cues).toHaveLength(3);
		expect(cues[0]).toMatchObject({ text: "Hello there.", startTime: 10, duration: 1 });
		expect(cues[1].startTime).toBeCloseTo(11.3, 5);
		expect(cues[1].startTime + cues[1].duration).toBeCloseTo(cues[2].startTime, 5);
		expect(cues[2].startTime + cues[2].duration).toBeCloseTo(15.3, 5);
	});

	test("file names come from the first words and never repeat", () => {
		expect(speechFileName("Welcome to AOSO CUT, the best", [])).toBe("Voice - Welcome to AOSO CUT.wav");
		expect(speechFileName("Welcome to AOSO CUT. Make", [])).toBe("Voice - Welcome to AOSO CUT.wav");
		expect(speechFileName("مرحبا، كيف الحال؟", [])).toBe("Voice - مرحبا، كيف الحال.wav");
		expect(speechFileName("مرحبا بكم في البرنامج اليوم", [])).toBe("Voice - مرحبا بكم في البرنامج.wav");
		expect(speechFileName("a/b?c", ["Voice - a b c.wav"])).toBe("Voice - a b c 2.wav");
		expect(speechFileName("  ", [])).toBe("Voice.wav");
	});
});
