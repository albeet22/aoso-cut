// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import desktop from "../../../../desktop/package.json";
import mobile from "../../../../mobile/package.json";
import { APP_VERSION } from "./version";

test("About shows the version being released", () => {
	expect(desktop.version).toBe(APP_VERSION);
	expect(mobile.version).toBe(APP_VERSION);
});

test("the release page tells what is new in this version, in both languages", async () => {
	const notes = await Bun.file(new URL("../../../../RELEASE_NOTES.md", import.meta.url)).text();
	expect(notes).toContain(`## New in ${APP_VERSION}`);
	expect(notes).toContain(`## الجديد في ${APP_VERSION}`);
});
