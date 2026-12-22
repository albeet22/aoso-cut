// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Fonts the person adds from their own files. They stay on this device, work
 * without internet, and travel inside the backups of the projects using them.
 */
import { create } from "zustand";
import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";
import { BUNDLED_FONT_FAMILIES } from "./bundled-fonts";
import { type FontFileInfo, readFontFile } from "./font-file";
import { fontsChanged } from "./fonts-version";
import { SYSTEM_FONTS } from "./system-fonts";

/** One file: a weight and slant of a family. */
export interface OwnFont extends FontFileInfo {
	id: string;
	fileName: string;
	addedAt: number;
	file: Blob;
}

const MAX_BYTES = 40 * 1024 * 1024;
export const FONT_FILE_TYPES = ".ttf,.otf,.woff,.woff2";

/** The families, newest first. */
export const useOwnFonts = create<{ families: string[] }>()(() => ({ families: [] }));

const store = new IndexedDBAdapter<OwnFont>({ dbName: "aoso-own-fonts", storeName: "fonts" });
let fonts: OwnFont[] = [];
let reading: Promise<void> | null = null;
/** The faces the page can draw with, by font id. */
const faces = new Map<string, Promise<FontFace | null>>();

function publish(): void {
	const newestFirst = [...fonts].sort((a, b) => b.addedAt - a.addedAt);
	useOwnFonts.setState({ families: [...new Set(newestFirst.map((font) => font.family))] });
	fontsChanged();
}

/** Reads the saved fonts, once. */
export function readOwnFonts(): Promise<void> {
	if (typeof indexedDB === "undefined" || typeof FontFace === "undefined") return Promise.resolve();
	reading ??= store
		.getAll()
		.then((saved) => {
			fonts = saved;
			if (saved.length > 0) publish();
		})
		.catch((error) => {
			console.warn("Your own fonts couldn't be read:", error);
			reading = null;
		});
	return reading;
}

export const isOwnFont = (family: string) => fonts.some((font) => font.family === family);
export const ownFontsOf = (families: string[]) => fonts.filter((font) => families.includes(font.family));

async function openFace(font: OwnFont): Promise<FontFace> {
	const face = new FontFace(font.family, await font.file.arrayBuffer(), {
		weight: font.weight,
		style: font.italic ? "italic" : "normal",
	});
	await face.load();
	return face;
}

/** Makes a family drawable; false when it isn't one of the person's own. */
export async function loadOwnFont(family: string): Promise<boolean> {
	await readOwnFonts();
	const own = fonts.filter((font) => font.family === family);
	if (own.length === 0) return false;
	await Promise.all(
		own.map((font) => {
			let face = faces.get(font.id);
			if (!face) {
				face = openFace(font).then(
					(opened) => {
						document.fonts.add(opened);
						return opened;
					},
					(error) => {
						console.warn(`The font ${font.fileName} couldn't be opened:`, error);
						return null;
					},
				);
				faces.set(font.id, face);
			}
			return face;
		}),
	);
	return true;
}

const idOf = ({ family, weight, italic }: FontFileInfo) => `${family}|${weight}|${italic ? "italic" : "normal"}`;

async function keep(font: OwnFont): Promise<void> {
	await store.set({ key: font.id, value: font });
	const old = await faces.get(font.id);
	if (old) document.fonts.delete(old);
	faces.delete(font.id);
	fonts = [...fonts.filter((other) => other.id !== font.id), font];
}

/** Adds font files. Returns the families added and the names of files that aren't fonts. */
export async function addOwnFonts(files: File[]): Promise<{ added: string[]; refused: string[] }> {
	await readOwnFonts();
	const added = new Set<string>();
	const refused: string[] = [];
	for (const file of files) {
		const bytes = file.size <= MAX_BYTES ? await file.arrayBuffer() : null;
		const info = bytes && (await readFontFile(bytes, file.name));
		if (!info) {
			refused.push(file.name);
			continue;
		}
		// The app's own fonts keep their names, or projects using them would change.
		if (BUNDLED_FONT_FAMILIES.has(info.family) || SYSTEM_FONTS.has(info.family)) info.family = `${info.family} (2)`;
		const font: OwnFont = {
			...info,
			id: idOf(info),
			fileName: file.name,
			addedAt: Date.now(),
			file: new Blob([bytes], { type: file.type || "font/ttf" }),
		};
		try {
			// Only what the browser can really draw is kept.
			await openFace(font);
		} catch {
			refused.push(file.name);
			continue;
		}
		await keep(font);
		added.add(info.family);
	}
	await Promise.all([...added].map(loadOwnFont));
	if (added.size > 0) publish();
	return { added: [...added], refused };
}

/** Takes a family away with all its files. */
export async function removeOwnFont(family: string): Promise<void> {
	await readOwnFonts();
	for (const font of fonts.filter((other) => other.family === family)) {
		await store.remove(font.id);
		const face = await faces.get(font.id);
		if (face) document.fonts.delete(face);
		faces.delete(font.id);
	}
	fonts = fonts.filter((font) => font.family !== family);
	publish();
}

/** Fonts that came inside a backup; the ones already here stay as they are. */
export async function restoreOwnFonts(incoming: Array<Omit<OwnFont, "id" | "addedAt">>): Promise<void> {
	await readOwnFonts();
	let kept = 0;
	for (const font of incoming) {
		const id = idOf(font);
		if (fonts.some((other) => other.id === id)) continue;
		await keep({ ...font, id, addedAt: Date.now() });
		kept++;
	}
	if (kept > 0) publish();
}
