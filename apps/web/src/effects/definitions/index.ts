import { effectsRegistry } from "../registry";
import { blurEffectDefinition } from "./blur";
import { FX_DEFINITIONS } from "@/fx/definitions";
import { CAMERA, CAMERA_PARAMS } from "@/stage/camera";
import type { EffectDefinition } from "@/effects/types";

// Effect clips drawn by the fx engine are registered with this prefix.
import { FX_LAYER_PREFIX } from "@/fx/layers";

/**
 * Every clip video effect can also live on the timeline as its own effect
 * clip. The built-in compositor has no shader passes for these (it skips
 * them); the renderer applies them with the fx engine to the clips below.
 */
const fxLayerDefinitions: EffectDefinition[] = FX_DEFINITIONS.map((fx) => ({
	type: `${FX_LAYER_PREFIX}${fx.id}`,
	name: fx.name,
	keywords: fx.keywords,
	params: [
		{
			key: "amount",
			label: "Strength",
			type: "number",
			default: Math.round(fx.defaultAmount * 100),
			min: 0,
			max: 100,
			step: 1,
			look: { unit: "%" },
		},
	],
	renderer: { passes: [], buildPasses: () => [] },
}));

/** Looks at the clips below it; the renderer places them accordingly. */
const cameraDefinition: EffectDefinition = {
	type: CAMERA,
	name: "Camera",
	keywords: ["camera", "3d", "zoom", "pan", "orbit", "focus"],
	params: CAMERA_PARAMS,
	renderer: { passes: [], buildPasses: () => [] },
};

const defaultEffects = [blurEffectDefinition, cameraDefinition, ...fxLayerDefinitions];

export function registerDefaultEffects(): void {
	for (const definition of defaultEffects) {
		if (effectsRegistry.has(definition.type)) {
			continue;
		}
		effectsRegistry.register({
			key: definition.type,
			definition,
		});
	}
}
