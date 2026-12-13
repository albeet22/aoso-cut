import { describe, expect, test } from "bun:test";
import { cleanTranslation, sentenceGroups, splitTranslation } from "./apply";
import { detectLanguage, translationRoute } from "./languages";

describe("caption translation helpers", () => {
	test("captions are joined into sentences", () => {
		const items = [
			{ text: "Welcome to the editor.", start: 0, end: 1 },
			{ text: "Today we will", start: 1.1, end: 2 },
			{ text: "learn how to", start: 2.1, end: 3 },
			{ text: "make videos", start: 3.1, end: 4 },
			{ text: "after a pause", start: 6, end: 7 },
		];
		expect(sentenceGroups(items)).toEqual([[0], [1, 2, 3], [4]]);
	});
	test("a translation is shared out over its captions, none left empty", () => {
		const parts = splitTranslation("اليوم سوف نتعلم كيف نصنع الفيديوهات", ["Today we will", "learn how to", "make videos"]);
		expect(parts).toHaveLength(3);
		expect(parts.every((p) => p.length > 0)).toBe(true);
		expect(parts.join(" ")).toBe("اليوم سوف نتعلم كيف نصنع الفيديوهات");
	});
	test("stray marks are removed", () => {
		expect(cleanTranslation("* جعل  جميلة")).toBe("جعل جميلة");
		expect(cleanTranslation("Welcome to the app....")).toBe("Welcome to the app...");
	});
	test("routes go through English when needed", () => {
		expect(translationRoute("ar", "fr")).toEqual(["Xenova/opus-mt-ar-en", "Xenova/opus-mt-en-fr"]);
		expect(translationRoute("en", "ar")).toEqual(["Xenova/opus-mt-en-ar"]);
		expect(translationRoute("hi", "ar")).toBeNull();
		expect(detectLanguage(["مرحبا بكم", "hi"])).toBe("ar");
	});
});
