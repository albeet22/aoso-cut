// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { isHeavyVideo } from "@/media/proxy";
import { translateString } from "@/i18n/translate-dom";

const base = { bytes: 200 * 1024 ** 2, seconds: 120, codec: "avc", mode: "auto" as const };

test("auto: anything above 720p-class or heavy gets a proxy, light 720p does not", () => {
	expect(isHeavyVideo({ ...base, width: 3840, height: 2160 })).toBe(true);
	expect(isHeavyVideo({ ...base, width: 1920, height: 1080 })).toBe(true);
	expect(isHeavyVideo({ ...base, width: 1280, height: 720 })).toBe(false);
	// 3.8 GB, 10 minutes of 1080p ≈ 54 Mbps.
	expect(isHeavyVideo({ ...base, width: 1920, height: 1080, bytes: 3.8 * 1024 ** 3, seconds: 600 })).toBe(true);
	expect(isHeavyVideo({ ...base, width: 1920, height: 1080, codec: "hevc" })).toBe(true);
	// Small files are never touched.
	expect(isHeavyVideo({ ...base, width: 1280, height: 720, codec: "hevc" })).toBe(false);
});

test("fast and original modes", () => {
	expect(isHeavyVideo({ ...base, width: 1920, height: 1080, mode: "fast" })).toBe(true);
	expect(isHeavyVideo({ ...base, width: 960, height: 540, mode: "fast" })).toBe(false);
	expect(isHeavyVideo({ ...base, width: 3840, height: 2160, mode: "original" })).toBe(false);
});

test("settings text translates", () => {
	expect(translateString("Smaller 540p copies for slower PCs. Export always uses the originals.")).toBe(
		"نسخ أصغر بدقة 540p للأجهزة الأبطأ. التصدير يستخدم الملفات الأصلية دائمًا.",
	);
});
