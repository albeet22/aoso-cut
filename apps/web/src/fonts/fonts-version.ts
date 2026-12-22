// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { create } from "zustand";

const SETTLE_MS = 150;

/**
 * Goes up whenever the page can draw a font it couldn't before, or can no
 * longer. Texts measured with a stand-in font are then laid out again.
 */
export const useFontsVersion = create<{ version: number }>()(() => ({ version: 0 }));

export function fontsChanged(): void {
	useFontsVersion.setState((state) => ({ version: state.version + 1 }));
}

/**
 * Follows the fonts that arrive on their own (a slow connection), as far as
 * the project uses them: the lists load many more. Returns how to stop.
 */
export function watchFonts(usedFamilies: () => string[]): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const arrived = (event: FontFaceSetLoadEvent) => {
		const used = new Set(usedFamilies());
		if (!event.fontfaces.some((face) => used.has(face.family.replace(/^["']|["']$/g, "")))) return;
		clearTimeout(timer);
		timer = setTimeout(fontsChanged, SETTLE_MS);
	};
	document.fonts.addEventListener("loadingdone", arrived);
	return () => {
		clearTimeout(timer);
		document.fonts.removeEventListener("loadingdone", arrived);
	};
}
