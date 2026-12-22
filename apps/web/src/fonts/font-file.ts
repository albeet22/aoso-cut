// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Reads what a font file says about itself: its family, weight and slant. */

export interface FontFileInfo {
	family: string;
	/** For CSS: "400", or "100 900" for a variable font. */
	weight: string;
	italic: boolean;
}

const WEIGHT_WORDS: Array<[RegExp, number]> = [
	[/thin|hairline/i, 100],
	[/(extra|ultra)[\s_-]?light/i, 200],
	[/(semi|demi)[\s_-]?bold/i, 600],
	[/(extra|ultra)[\s_-]?bold/i, 800],
	[/black|heavy/i, 900],
	[/light/i, 300],
	[/medium/i, 500],
	[/bold/i, 700],
];
const STYLE_WORDS =
	/[\s_-]*(thin|hairline|(extra|ultra|semi|demi)?[\s_-]?(light|bold)|regular|normal|book|medium|black|heavy|italic|oblique|variable(font)?|vf|webfont|\[[^\]]*\])$/i;

/** The same from a file's name, for files whose inside can't be read ("Tajawal-Bold.woff2"). */
export function infoFromFileName(fileName: string): FontFileInfo {
	const base = fileName.replace(/\.[^.]+$/, "");
	let family = base;
	for (let next = family.replace(STYLE_WORDS, ""); next !== family && next.trim(); next = family.replace(STYLE_WORDS, "")) {
		family = next;
	}
	return {
		family: cleanName(family.replace(/[_-]+/g, " ")) || cleanName(base) || "My font",
		weight: String(WEIGHT_WORDS.find(([word]) => word.test(base))?.[1] ?? 400),
		italic: /italic|oblique/i.test(base),
	};
}

/** Quotes and commas would break the name where it is used as a CSS font family. */
function cleanName(name: string): string {
	return name
		.replace(/["'`,;\\\u0000-\u001f]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 60);
}

type Tables = Map<string, DataView>;

function tag(view: DataView, at: number): string {
	return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

/** TrueType and OpenType: the tables lie in the file as they are. */
function sfntTables(view: DataView): Tables {
	const tables: Tables = new Map();
	const count = view.getUint16(4);
	for (let i = 0; i < count; i++) {
		const at = 12 + i * 16;
		tables.set(tag(view, at), new DataView(view.buffer, view.byteOffset + view.getUint32(at + 8), view.getUint32(at + 12)));
	}
	return tables;
}

/** WOFF: the same tables, each packed on its own. */
async function woffTables(view: DataView): Promise<Tables> {
	const tables: Tables = new Map();
	const count = view.getUint16(12);
	for (let i = 0; i < count; i++) {
		const at = 44 + i * 20;
		const name = tag(view, at);
		if (name !== "name" && name !== "OS/2" && name !== "fvar") continue;
		const packed = new Uint8Array(view.buffer, view.byteOffset + view.getUint32(at + 4), view.getUint32(at + 8));
		if (packed.length === view.getUint32(at + 12)) {
			tables.set(name, new DataView(packed.buffer, packed.byteOffset, packed.length));
			continue;
		}
		const plain = new Response(new Blob([packed as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate")));
		tables.set(name, new DataView(await plain.arrayBuffer()));
	}
	return tables;
}

/** The family name, in English when the font has it. */
function readFamily(name: DataView): string {
	const count = name.getUint16(2);
	const strings = name.getUint16(4);
	let best = { rank: -1, text: "" };
	for (let i = 0; i < count; i++) {
		const at = 6 + i * 12;
		const platform = name.getUint16(at);
		const language = name.getUint16(at + 4);
		const id = name.getUint16(at + 6);
		if ((id !== 1 && id !== 16) || (platform !== 0 && platform !== 1 && platform !== 3)) continue;
		const bytes = new Uint8Array(name.buffer, name.byteOffset + strings + name.getUint16(at + 10), name.getUint16(at + 8));
		const text = cleanName(new TextDecoder(platform === 1 ? "macintosh" : "utf-16be").decode(bytes));
		const isEnglish = platform === 3 ? language === 0x409 : language === 0;
		// 16 names the family of all its weights; 1 may be only "Cairo Light".
		const rank = (id === 16 ? 4 : 0) + (isEnglish ? 2 : 0) + (platform === 1 ? 0 : 1);
		if (text && rank > best.rank) best = { rank, text };
	}
	return best.text;
}

/** The range of a variable font's weights, or null. */
function readWeightRange(fvar: DataView): string | null {
	const first = fvar.getUint16(4);
	const count = fvar.getUint16(8);
	const size = fvar.getUint16(10);
	for (let i = 0; i < count; i++) {
		const at = first + i * size;
		if (tag(fvar, at) !== "wght") continue;
		const limit = (offset: number) => Math.min(1000, Math.max(1, Math.round(fvar.getInt32(at + offset) / 65536)));
		return `${limit(4)} ${limit(12)}`;
	}
	return null;
}

/** What the file says; null when it isn't a font file. */
export async function readFontFile(bytes: ArrayBuffer, fileName: string): Promise<FontFileInfo | null> {
	if (bytes.byteLength < 48) return null;
	const view = new DataView(bytes);
	const kind = view.getUint32(0);
	const guess = infoFromFileName(fileName);
	try {
		let tables: Tables;
		if (kind === 0x00010000 || kind === 0x4f54544f || kind === 0x74727565) tables = sfntTables(view);
		else if (kind === 0x774f4646) tables = await woffTables(view);
		// WOFF2 is packed as a whole: its name is the best there is.
		else return kind === 0x774f4632 ? guess : null;

		const name = tables.get("name");
		const os2 = tables.get("OS/2");
		const fvar = tables.get("fvar");
		const weight = os2 ? Math.min(1000, Math.max(1, os2.getUint16(4) || 400)) : Number(guess.weight);
		return {
			family: (name && readFamily(name)) || guess.family,
			weight: (fvar && readWeightRange(fvar)) || String(weight),
			italic: os2 ? (os2.getUint16(62) & 1) === 1 : guess.italic,
		};
	} catch {
		// Damaged tables: the browser decides whether it can still draw it.
		return guess;
	}
}
