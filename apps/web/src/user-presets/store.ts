// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Your own text styles and effect sets, kept on this computer and offered
 * in every project. (Whole-project templates live with the projects; see
 * ./project-templates.ts.)
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ClipFx } from "@/fx/definitions";
import type { ClipMotion } from "@/motion/definitions";
import type { TextPreset } from "@/text/presets";

export interface EffectSet {
	id: string;
	name: string;
	fx: Array<Omit<ClipFx, "id">>;
}

interface UserPresetsState {
	textStyles: TextPreset[];
	effectSets: EffectSet[];
	addTextStyle: (style: Omit<TextPreset, "id" | "group">) => void;
	addEffectSet: (set: Omit<EffectSet, "id">) => void;
	remove: (id: string) => void;
}

const id = () => `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const useUserPresets = create<UserPresetsState>()(
	persist(
		(set) => ({
			textStyles: [],
			effectSets: [],
			addTextStyle: (style) =>
				set((state) => ({
					textStyles: [{ ...style, id: id(), group: "titles" as TextPreset["group"] }, ...state.textStyles].slice(0, 60),
				})),
			addEffectSet: (fxSet) => set((state) => ({ effectSets: [{ ...fxSet, id: id() }, ...state.effectSets].slice(0, 60) })),
			remove: (removeId) =>
				set((state) => ({
					textStyles: state.textStyles.filter((s) => s.id !== removeId),
					effectSets: state.effectSets.filter((s) => s.id !== removeId),
				})),
		}),
		{ name: "aoso-user-presets" },
	),
);

/** The look of a text clip: everything but its words and its place. */
export function textStyleFromParams(params: Record<string, unknown>): Record<string, string | number | boolean> {
	const style: Record<string, string | number | boolean> = {};
	for (const [key, value] of Object.entries(params)) {
		if (key === "content" || key.startsWith("transform.") || key === "opacity") continue;
		if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") style[key] = value;
	}
	return style;
}

export function makeTextStyle({
	params,
	motion,
	name,
}: {
	params: Record<string, unknown>;
	motion?: ClipMotion;
	name?: string;
}): Omit<TextPreset, "id" | "group"> {
	const content = typeof params.content === "string" ? params.content.trim() : "";
	const sample = content.split("\n")[0].slice(0, 24) || "My style";
	return { name: name?.trim() || sample, sample, params: textStyleFromParams(params), ...(motion && { motion }) };
}

/** Fresh copies of a set's effects, ready to put on a clip. */
export function effectsFromSet(set: EffectSet, newId: () => string): ClipFx[] {
	return set.fx.map((fx) => ({ ...fx, id: newId() }) as ClipFx);
}
