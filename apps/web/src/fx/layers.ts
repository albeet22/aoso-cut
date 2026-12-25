// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { resolveAnimationPathValueAtTime } from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import { TICKS_PER_SECOND } from "@/wasm";
import type { ClipFx } from "./definitions";
import { getFxDefinition } from "./definitions";

/** An effect clip from the timeline, applied to the clips beneath it. */
export interface FxLayer {
	id: string;
	type: string;
	/** 0..1, unless its keyframes say otherwise. */
	amount: number;
	animations?: ElementAnimations;
	startTime: number;
	duration: number;
}

export const FX_LAYER_PREFIX = "fx-";

export function fxLayerFromElement(element: {
	id: string;
	effectType: string;
	params: Record<string, unknown>;
	animations?: ElementAnimations;
	startTime: number;
	duration: number;
}): FxLayer | null {
	if (!element.effectType.startsWith(FX_LAYER_PREFIX)) return null;
	const type = element.effectType.slice(FX_LAYER_PREFIX.length);
	if (!getFxDefinition(type)) return null;
	const raw = element.params.amount;
	const amount = typeof raw === "number" && Number.isFinite(raw) ? raw / 100 : 0.5;
	return { id: element.id, type, amount, animations: element.animations, startTime: element.startTime, duration: element.duration };
}

/** Clip effects plus every effect clip active at `time` (ticks). */
export function combineFx({
	clipFx,
	layers,
	time,
}: {
	clipFx: ClipFx[] | undefined;
	layers: FxLayer[] | undefined;
	time: number;
}): ClipFx[] | undefined {
	if (!layers || layers.length === 0) return clipFx;
	const active: ClipFx[] = [];
	for (const layer of layers) {
		if (time < layer.startTime - 1e-6 || time >= layer.startTime + layer.duration + 1e-6) continue;
		active.push({
			id: `layer:${layer.id}`,
			type: layer.type,
			amount:
				resolveAnimationPathValueAtTime({
					animations: layer.animations,
					propertyPath: "amount",
					localTime: Math.max(0, time - layer.startTime),
					fallbackValue: layer.amount * 100,
				}) / 100,
			enabled: true,
			time: (time - layer.startTime) / TICKS_PER_SECOND,
		});
	}
	if (active.length === 0) return clipFx;
	return [...(clipFx ?? []), ...active];
}
