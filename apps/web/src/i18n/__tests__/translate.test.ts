// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { translateString } from "@/i18n/translate-dom";
import { AR } from "@/i18n/ar";

describe("Arabic interface", () => {
	test("exact strings translate and keep surrounding spaces", () => {
		expect(translateString("Export")).toBe("تصدير");
		expect(translateString("  New project ")).toBe("  مشروع جديد ");
	});

	test("wrapped text with line breaks still matches", () => {
		expect(
			translateString("Import a subtitle file (.srt or .ass) to add captions as editable\n\t\t\ttext on the timeline."),
		).toBe("استورد ملف ترجمة (.srt أو .ass) لإضافته كنص قابل للتعديل على الخط الزمني.");
	});

	test("dynamic strings use patterns", () => {
		expect(translateString("3 items selected")).toBe("3 عناصر محددة");
		expect(translateString("Reversing clip… 42%")).toBe("جارٍ عكس المقطع… 42%");
		expect(translateString("120 BPM · 64 beats")).toBe("120 نبضة/دقيقة · 64 ضربة");
	});

	test("unknown text and user content stay as they are", () => {
		expect(translateString("my holiday video.mp4")).toBeNull();
		expect(translateString("")).toBeNull();
	});

	test("every translation is actually Arabic", () => {
		for (const [english, arabic] of Object.entries(AR)) {
			if (/^[A-Z0-9&]+$/.test(english)) continue; // acronyms like VHS stay
			expect(/[؀-ۿ]/.test(arabic)).toBe(true);
		}
	});
});

test("names inside a message are translated too", () => {
	expect(translateString("Side by side applied")).toBe("تم تطبيق جنبًا إلى جنب");
	expect(translateString("120 BPM · 16 beats")).toBe("120 نبضة/دقيقة · 16 ضربة");
});
