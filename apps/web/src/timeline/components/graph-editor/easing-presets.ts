import type { NormalizedCubicBezier } from "@/animation/types";

export const PRESET_MATCH_TOLERANCE = 0.02;

export interface EasingPreset {
	id: string;
	label: string;
	value: NormalizedCubicBezier;
	isCustom?: boolean;
}

export const BUILTIN_PRESETS: EasingPreset[] = [
	{ id: "smooth", label: "Smooth", value: [0.25, 0.1, 0.25, 1] },
	{ id: "ease-out", label: "Ease out", value: [0, 0, 0.2, 1] },
	{ id: "ease-in", label: "Ease in", value: [0.8, 0, 1, 1] },
	{ id: "ease-in-out", label: "In out", value: [0.4, 0, 0.2, 1] },
	{ id: "pop", label: "Pop", value: [0.175, 0.885, 0.32, 1.275] },
	{ id: "linear", label: "Linear", value: [0, 0, 1, 1] },
	{ id: "expo-out", label: "Fast start", value: [0.16, 1, 0.3, 1] },
	{ id: "expo-in", label: "Slow start", value: [0.7, 0, 0.84, 0] },
	{ id: "overshoot", label: "Overshoot", value: [0.34, 1.56, 0.64, 1] },
	{ id: "anticipate", label: "Wind up", value: [0.36, 0, 0.66, -0.56] },
	{ id: "back-in-out", label: "Back in out", value: [0.68, -0.6, 0.32, 1.6] },
	{ id: "slow-middle", label: "Slow middle", value: [0.1, 0.9, 0.9, 0.1] },
];
