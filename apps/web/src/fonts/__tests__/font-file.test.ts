// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, test } from "bun:test";
import { deflateSync } from "node:zlib";
import { infoFromFileName, readFontFile } from "../font-file";

type NameRecord = { platform: number; language: number; id: number; text: string };

function nameTable(records: NameRecord[]): Uint8Array {
	const strings = records.map(({ platform, text }) =>
		platform === 1
			? new TextEncoder().encode(text)
			: new Uint8Array([...text].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255])),
	);
	const bytes = new Uint8Array(6 + records.length * 12 + strings.reduce((sum, s) => sum + s.length, 0));
	const view = new DataView(bytes.buffer);
	view.setUint16(2, records.length);
	view.setUint16(4, 6 + records.length * 12);
	let at = 0;
	records.forEach((record, i) => {
		const row = 6 + i * 12;
		view.setUint16(row, record.platform);
		view.setUint16(row + 2, 1);
		view.setUint16(row + 4, record.language);
		view.setUint16(row + 6, record.id);
		view.setUint16(row + 8, strings[i].length);
		view.setUint16(row + 10, at);
		bytes.set(strings[i], 6 + records.length * 12 + at);
		at += strings[i].length;
	});
	return bytes;
}

function os2Table(weight: number, italic: boolean): Uint8Array {
	const bytes = new Uint8Array(78);
	const view = new DataView(bytes.buffer);
	view.setUint16(4, weight);
	view.setUint16(62, italic ? 1 : 0);
	return bytes;
}

function fvarTable(min: number, max: number): Uint8Array {
	const bytes = new Uint8Array(16 + 20);
	const view = new DataView(bytes.buffer);
	view.setUint16(4, 16);
	view.setUint16(8, 1);
	view.setUint16(10, 20);
	bytes.set(new TextEncoder().encode("wght"), 16);
	view.setInt32(20, min * 65536);
	view.setInt32(24, 400 * 65536);
	view.setInt32(28, max * 65536);
	return bytes;
}

function trueType(tables: Record<string, Uint8Array>): ArrayBuffer {
	const entries = Object.entries(tables);
	const start = 12 + entries.length * 16;
	const bytes = new Uint8Array(start + entries.reduce((sum, [, t]) => sum + t.length, 0) + 48);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, 0x00010000);
	view.setUint16(4, entries.length);
	let at = start;
	entries.forEach(([name, table], i) => {
		bytes.set(new TextEncoder().encode(name), 12 + i * 16);
		view.setUint32(12 + i * 16 + 8, at);
		view.setUint32(12 + i * 16 + 12, table.length);
		bytes.set(table, at);
		at += table.length;
	});
	return bytes.buffer;
}

function woff(tables: Record<string, Uint8Array>): ArrayBuffer {
	const entries = Object.entries(tables).map(([name, table]) => ({ name, table, packed: new Uint8Array(deflateSync(table)) }));
	const start = 44 + entries.length * 20;
	const bytes = new Uint8Array(start + entries.reduce((sum, e) => sum + e.packed.length, 0));
	const view = new DataView(bytes.buffer);
	view.setUint32(0, 0x774f4646);
	view.setUint16(12, entries.length);
	let at = start;
	entries.forEach(({ name, table, packed }, i) => {
		const row = 44 + i * 20;
		bytes.set(new TextEncoder().encode(name), row);
		view.setUint32(row + 4, at);
		view.setUint32(row + 8, packed.length);
		view.setUint32(row + 12, table.length);
		bytes.set(packed, at);
		at += packed.length;
	});
	return bytes.buffer;
}

describe("a font file", () => {
	test("names the family of all its weights, in English when it can", async () => {
		const bytes = trueType({
			name: nameTable([
				{ platform: 3, language: 0x401, id: 16, text: "خط الواحة" },
				{ platform: 3, language: 0x409, id: 1, text: "Waha Light" },
				{ platform: 3, language: 0x409, id: 16, text: "Waha" },
				{ platform: 1, language: 0, id: 1, text: "Waha Mac" },
			]),
			"OS/2": os2Table(300, true),
		});
		expect(await readFontFile(bytes, "whatever.ttf")).toEqual({ family: "Waha", weight: "300", italic: true });
	});

	test("an Arabic-only name is kept", async () => {
		const bytes = trueType({ name: nameTable([{ platform: 3, language: 0x401, id: 1, text: "خط الواحة" }]), "OS/2": os2Table(400, false) });
		expect((await readFontFile(bytes, "x.ttf"))?.family).toBe("خط الواحة");
	});

	test("a variable font covers its whole range of weights", async () => {
		const bytes = trueType({ name: nameTable([{ platform: 3, language: 0x409, id: 1, text: "Flex" }]), "OS/2": os2Table(400, false), fvar: fvarTable(100, 900) });
		expect((await readFontFile(bytes, "x.ttf"))?.weight).toBe("100 900");
	});

	test("WOFF is unpacked, WOFF2 goes by its name", async () => {
		const packed = woff({ name: nameTable([{ platform: 3, language: 0x409, id: 1, text: "Packed Sans With A Long Name" }]), "OS/2": os2Table(700, false) });
		expect(await readFontFile(packed, "x.woff")).toEqual({ family: "Packed Sans With A Long Name", weight: "700", italic: false });
		const woff2 = new Uint8Array(64);
		new DataView(woff2.buffer).setUint32(0, 0x774f4632);
		expect(await readFontFile(woff2.buffer, "Tajawal-ExtraBold.woff2")).toEqual({ family: "Tajawal", weight: "800", italic: false });
	});

	test("other files aren't fonts, and damaged ones go by their name", async () => {
		expect(await readFontFile(new TextEncoder().encode("this is a long enough text file, but no font at all").buffer as ArrayBuffer, "a.ttf")).toBeNull();
		expect(await readFontFile(new ArrayBuffer(3), "a.ttf")).toBeNull();
		const broken = trueType({ name: new Uint8Array([0, 0, 0, 200, 0, 6]) });
		expect((await readFontFile(broken, "Broken-Bold.ttf"))?.family).toBe("Broken");
	});
});

test("a file's name gives family, weight and slant", () => {
	expect(infoFromFileName("Cairo-SemiBold.ttf")).toEqual({ family: "Cairo", weight: "600", italic: false });
	expect(infoFromFileName("DIN Next LT Arabic Light Italic.otf")).toEqual({ family: "DIN Next LT Arabic", weight: "300", italic: true });
	expect(infoFromFileName("Inter[wght].ttf")).toEqual({ family: "Inter", weight: "400", italic: false });
	expect(infoFromFileName("Bold.ttf")).toEqual({ family: "Bold", weight: "700", italic: false });
	expect(infoFromFileName('odd"name,here.ttf').family).toBe("odd name here");
});
