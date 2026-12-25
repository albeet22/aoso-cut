// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * One design in several directions, colours or sizes shows as one card with
 * its variants inside, so a library reads as the designs it holds. This file
 * says which items belong together; ./components draws them.
 */

type Rule = [name: string, ids: RegExp];

const TRANSITION_RULES: Rule[] = [
	["Dip to colour", /^(dip-(?!white$)|x-dip-)/],
	["Colour flashes", /^(dip-white|flash-color|flash-black|x-flash-|x-burn-white)/],
	["Slide", /^slide-/],
	["Push", /^(push-|x-push-)/],
	["Whip pan", /^whip-/],
	["Cover", /^(cover-|x-cover-)/],
	["Uncover", /^uncover-/],
	["Motion blur", /^(blur-slide-|x-blur-slide-)/],
	["Elastic push", /^(elastic-slide$|x-elastic-)/],
	["Zoom slide", /^x-zoom-slide-/],
	["Overshoot slide", /^x-back-slide-/],
	["Bounce in", /^(bounce$|x-bounce-in-)/],
	["Zoom to a corner", /^zoom-corner-/],
	["Speed zoom", /^x-zoom-blur-/],
	["Spins", /^(spin|rotate|x-spin-|x-twist)/],
	["Swing in", /^x-swing-/],
	["Flips", /^(flip$|x-flip-)/],
	["Stretch and squeeze", /^(stretch|squeeze|x-stretch-|x-squeeze-)/],
	["Cube", /^space-cube-/],
	["Room", /^space-room-/],
	["Card", /^space-card-/],
	["Shelf", /^space-shelf-/],
	["Door", /^space-door-/],
	["Wipes", /^(wipe-|hard-wipe-|x-wipe-)/],
	["Soft wipe", /^soft-wipe-/],
	["Blinds", /^(blinds|columns$|stripes$|x-diag-blinds-|x-center-blinds-)/],
	["Bars and combs", /^(bars-|x-comb-)/],
	["Clock wipe", /^clock/],
	["Doors", /^(split$|split-vertical|barn-door|x-split-soft-|x-close-)/],
	["Checkerboard", /^(checker$|x-checker-)/],
	["Grid pop", /^x-grid-pop-/],
	["Tile sweep", /^x-tiles-sweep-/],
	["Random strips", /^x-strips-/],
	["Wave wipe", /^(wave-wipe$|x-wave-)/],
	["Zigzag wipe", /^(zigzag$|x-zigzag-)/],
	["Torn paper", /^x-torn-/],
	["Scallop wipe", /^x-scallop-/],
	["Closing shapes", /^(circle-close$|x-shape-.*-close$)/],
	["Circle", /^circle/],
	["Soft circle", /^x-soft-iris-/],
	["Stars", /^(star$|shape-star-|shape-burst$|x-shape-star-)/],
	["Tiles", /^tiles/],
	["Fan wipe", /^x-fan-/],
	["Bubbles", /^x-bubbles-/],
	["Dot grid", /^(dots$|x-dots-grid-)/],
	["Triangle mosaic", /^x-triangles-/],
	["Camera shake", /^(shake$|x-jitter-)/],
];

const EFFECT_RULES: Rule[] = [
	["Light sweep", /^(light-sweep$|x-sweep-)/],
	["Light leak", /^(light-leak$|rainbow-leak$|x-leak-)/],
	["Film grain", /^(film-grain$|x-grain-)/],
	["Old monitors", /^(gameboy|x-terminal-green|x-amber-monitor)$/],
	["Mosaic", /^(pixelate$|x-mosaic-)/],
	["Colour fringe", /^x-fringe-/],
	["Mirror", /^(mirror$|mirror-vertical$|x-mirror-)/],
	["Kaleidoscope", /^(kaleidoscope$|x-kaleido-)/],
	["Ripples", /^(ripple$|x-ripple-)/],
	["Colour tint", /^x-tint-/],
	["Vignette", /^(vignette$|color-vignette$|x-vignette-)/],
	["Sun glare", /^x-glare-/],
	["Blur", /^x-blur-/],
	["Duotone", /^(duotone$|x-duo-)/],
	["Colour map", /^x-map-/],
	["Hue shift", /^x-hue-/],
	["Neon outline", /^(neon-edges$|x-edges-)/],
	["Posterize", /^(posterize$|x-posterize-)/],
	["Halftone", /^(halftone$|x-halftone-)/],
	["Beat pulse", /^(zoom-pulse$|x-pulse-)/],
	["Handheld camera", /^x-handheld-/],
	["Widescreen bars", /^(cinema-bars$|x-bars-|x-pillars-)/],
	["Coloured border", /^x-border-/],
	["Split screen", /^(split-\d|x-split-)/],
	["Colour cycle", /^x-cycle-/],
];

function byRules(rules: Rule[]): (item: { id: string }) => string | null {
	const known = new Map<string, string | null>();
	return ({ id }) => {
		let name = known.get(id);
		if (name === undefined) {
			name = rules.find(([, ids]) => ids.test(id))?.[0] ?? null;
			known.set(id, name);
		}
		return name;
	};
}

export const transitionFamily = byRules(TRANSITION_RULES);
export const effectFamily = byRules(EFFECT_RULES);

/** "Tag, Red" and "Tag, Blue" are the design "Tag". */
export function titleFamily({ name }: { name: string }): string {
	return name.split(", ")[0];
}

/** "Neon mint, Orbitron" and "Neon mint, Teko" are the style "Neon mint". */
export function textFamily({ name }: { name: string }): string | null {
	return name.includes(", ") ? name.split(", ")[0] : null;
}

/** "Portrait 3" is one of the "Portrait" filters, and so are "Moody" and "Moody 3". */
export function filterFamily({ id, name }: { id: string; name: string }): string | null {
	return /^([a-z]+-\d|moody|vintage|pastel)$/.test(id) ? name.replace(/ \d+$/, "") : null;
}

const SOUND_RULES: Array<[RegExp, string | null]> = [
	[/^(?:Fast|Quick|Medium|Slow|Long) (airy|dark|bright) whoosh/, null],
	[/^(Riser|Downlifter) \d/, "$1"],
	[/^(Slide whistle (?:up|down))(?: [\d.]+s)?$/, "$1"],
	[/^(Beat|Dance beat) \d+ BPM$/, "$1"],
	[/^Chime /, "Chime"],
	[/^(Piano|Pluck) chord /, "$1 chord"],
	[/^(Pluck|Bell|Marimba|Organ|Synth) note /, "$1 note"],
	[/^(Bell|Marimba|Glass) arpeggio /, "$1 arpeggio"],
	[/^Soft pad /, "Soft pad"],
	[/^Phone key /, "Phone key"],
	[/^(.+?) \d+(?: \((?:bell|marimba)\))?$/, "$1"],
];
const WHOOSH = { airy: "Airy whoosh", dark: "Dark whoosh", bright: "Bright whoosh" } as const;

/** "Punch 4" is one of the "Punch" sounds; notes and chords go by instrument. */
export function soundFamily({ name }: { name: string }): string {
	for (const [pattern, family] of SOUND_RULES) {
		const match = pattern.exec(name);
		if (!match) continue;
		return family === null ? WHOOSH[match[1] as keyof typeof WHOOSH] : family.replace("$1", match[1]);
	}
	return name;
}

export interface FamilyEntry<T> {
	/** The family's name, or the item's own when it stands alone. */
	name: string;
	items: T[];
}

/**
 * The list as the grid shows it: a family at the place of its first member,
 * everything else as it comes. A "family" of one stands alone.
 */
export function groupFamilies<T>(items: readonly T[], familyOf: (item: T) => string | null): Array<FamilyEntry<T>> {
	const out: Array<FamilyEntry<T>> = [];
	const byName = new Map<string, FamilyEntry<T>>();
	for (const item of items) {
		const name = familyOf(item);
		const existing = name === null ? undefined : byName.get(name);
		if (existing) {
			existing.items.push(item);
			continue;
		}
		const entry: FamilyEntry<T> = { name: name ?? "", items: [item] };
		if (name !== null) byName.set(name, entry);
		out.push(entry);
	}
	return out;
}

export interface Section<T> {
	key: string;
	title: string;
	items: T[];
}

/** Items under their headings; a family stays together, where most of it belongs. */
export function toSections<T extends { group: string }>(
	items: readonly T[],
	groups: ReadonlyArray<{ key: string; title: string }>,
	familyOf: (item: T) => string | null,
): Array<Section<T>> {
	const votes = new Map<string, Map<string, number>>();
	for (const item of items) {
		const family = familyOf(item);
		if (family === null) continue;
		const count = votes.get(family) ?? new Map<string, number>();
		count.set(item.group, (count.get(item.group) ?? 0) + 1);
		votes.set(family, count);
	}
	const home = new Map<string, string>();
	for (const [family, count] of votes) {
		home.set(family, [...count].reduce((best, next) => (next[1] > best[1] ? next : best))[0]);
	}
	const sections = new Map<string, T[]>(groups.map((group) => [group.key, []]));
	for (const item of items) {
		const family = familyOf(item);
		sections.get(family === null ? item.group : (home.get(family) ?? item.group))?.push(item);
	}
	return groups.map(({ key, title }) => ({ key, title, items: sections.get(key) ?? [] })).filter((section) => section.items.length > 0);
}
