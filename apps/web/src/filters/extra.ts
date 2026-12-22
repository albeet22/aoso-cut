// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The third filter set: named looks, each in six strengths or tints made
 * from one base recipe, so a family goes from subtle to strong.
 */
import type { FilterParts, FilterPreset } from "./definitions";

type Look = [id: string, name: string, base: FilterParts, hueSpread?: number];

const LOOKS: Look[] = [
	["city", "City", { contrast: 0.18, saturate: -0.2, hue: 10, brightness: -0.02 }],
	["travel", "Travel", { saturate: 0.35, contrast: 0.1, brightness: 0.05, sepia: 0.08 }],
	["selfie", "Selfie", { brightness: 0.1, contrast: -0.1, saturate: 0.08, sepia: 0.06 }],
	["beach", "Beach", { brightness: 0.1, saturate: 0.35, hue: 8, contrast: 0.05 }],
	["snow", "Snow", { brightness: 0.14, saturate: -0.25, hue: 16, contrast: 0.06 }],
	["autumn", "Autumn", { sepia: 0.3, saturate: 0.35, hue: -14, contrast: 0.08 }],
	["spring", "Springtime", { saturate: 0.3, brightness: 0.08, hue: -6, contrast: -0.04 }],
	["summer", "Summer", { saturate: 0.45, brightness: 0.06, sepia: 0.12, hue: -8 }],
	["winter", "Winter", { saturate: -0.3, hue: 22, brightness: 0.04, contrast: 0.1 }],
	["coffee", "Coffee", { sepia: 0.45, contrast: 0.12, brightness: -0.04, saturate: -0.1 }],
	["instant", "Instant", { contrast: -0.15, brightness: 0.08, sepia: 0.2, saturate: -0.05, hue: -4 }],
	["seventies", "70s", { sepia: 0.38, saturate: 0.15, contrast: -0.1, hue: -10 }],
	["eighties", "80s", { saturate: 0.5, hue: 18, contrast: 0.15 }, 10],
	["nineties", "90s", { contrast: 0.1, saturate: -0.12, sepia: 0.15, brightness: 0.03 }],
	["dusk", "Dusk", { brightness: -0.08, hue: -22, saturate: 0.25, sepia: 0.15 }],
	["dawn", "Dawn", { brightness: 0.08, hue: -10, sepia: 0.18, saturate: 0.15, contrast: -0.06 }],
	["tropical", "Tropical", { saturate: 0.6, hue: -10, contrast: 0.1 }, 8],
	["urban", "Urban grey", { saturate: -0.45, contrast: 0.22, brightness: -0.04 }],
	["faded", "Faded film", { contrast: -0.3, brightness: 0.1, saturate: -0.2, sepia: 0.1 }],
	["bleach", "Bleach bypass", { saturate: -0.55, contrast: 0.4, brightness: 0.02 }],
	["cross", "Cross process", { saturate: 0.4, hue: 25, contrast: 0.2, brightness: 0.03 }, 12],
	["lomo", "Lomo", { saturate: 0.55, contrast: 0.35, brightness: -0.05 }],
	["chrome", "Chrome", { contrast: 0.25, saturate: 0.2, brightness: 0.04, hue: 4 }],
	["matte", "Matte black", { contrast: -0.22, brightness: -0.04, saturate: -0.15 }],
	["skin", "Soft skin", { brightness: 0.08, contrast: -0.12, sepia: 0.1, saturate: -0.04 }],
	["food", "Tasty", { saturate: 0.4, sepia: 0.15, contrast: 0.08, brightness: 0.04, hue: -5 }],
	["sky", "Blue sky", { saturate: 0.3, hue: 6, contrast: 0.12 }],
	["green", "Greenery", { saturate: 0.35, hue: -18, contrast: 0.06 }],
	["ocean", "Deep ocean", { saturate: 0.25, hue: 24, brightness: -0.04, contrast: 0.1 }],
	["rosegold", "Rose gold", { sepia: 0.25, hue: -28, saturate: 0.2, brightness: 0.05 }],
	["lavender", "Lavender", { hue: 35, saturate: -0.05, brightness: 0.08, contrast: -0.06 }],
	["mint", "Mint", { hue: -40, saturate: -0.1, brightness: 0.08, contrast: -0.05 }],
	["golden", "Golden", { sepia: 0.5, saturate: 0.3, brightness: 0.06, hue: -12 }],
	["silver", "Silver", { grayscale: 0.85, contrast: 0.12, brightness: 0.06 }],
	["ink", "Ink", { grayscale: 1, contrast: 0.7, brightness: -0.05 }],
	["drama", "Drama", { contrast: 0.5, saturate: -0.25, brightness: -0.08, sepia: 0.06 }],
];

/** Six steps: from half strength to one and a half, with a small hue drift. */
const STEPS = [0.5, 0.75, 1, 1.15, 1.3, 1.5];

function scale(base: FilterParts, k: number, hueDrift: number): FilterParts {
	const out: FilterParts = {};
	const r = (v: number) => Math.round(v * 1000) / 1000;
	if (base.brightness !== undefined) out.brightness = r(base.brightness * k);
	if (base.contrast !== undefined) out.contrast = r(base.contrast * k);
	if (base.saturate !== undefined) out.saturate = r(Math.max(-1, base.saturate * k));
	if (base.sepia !== undefined) out.sepia = r(Math.min(1, base.sepia * k));
	if (base.grayscale !== undefined) out.grayscale = r(Math.min(1, base.grayscale * Math.min(1.1, 0.6 + k * 0.4)));
	if (base.hue !== undefined || hueDrift) out.hue = r((base.hue ?? 0) * k + hueDrift);
	return out;
}

export const EXTRA_FILTERS: FilterPreset[] = LOOKS.flatMap(([id, name, base, spread = 0]) =>
	STEPS.map((k, i) => ({
		id: `x-${id}-${i + 1}`,
		name: `${name} ${i + 1}`,
		parts: scale(base, k, spread ? (i - 2.5) * (spread / 2.5) : 0),
	})),
);
