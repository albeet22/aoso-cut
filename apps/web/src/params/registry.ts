import type {
	ParamDefinition,
	ParamValue,
	ParamValues,
} from "@/params";
import { MAX_TRANSFORM_SCALE } from "@/animation/transform";
import type { BlendMode } from "@/rendering";
import type {
	ElementType,
	TimelineElement,
} from "@/timeline";
import { effectsRegistry } from "@/effects/registry";
import { DEFAULTS } from "@/timeline/defaults";
import { VOLUME_DB_MAX, VOLUME_DB_MIN } from "@/timeline/audio-constants";
import {
	CORNER_RADIUS_MAX,
	CORNER_RADIUS_MIN,
} from "@/text/background";

import { DefinitionRegistry } from "./definition-registry";

export type ElementParamDefinition<TKey extends string = string> =
	ParamDefinition<TKey> & {
		read?: ({ element }: { element: TimelineElement }) => ParamValue | null;
		write?: ({
			element,
			value,
		}: {
			element: TimelineElement;
			value: ParamValue;
		}) => TimelineElement;
	};

export function buildDefaultParamValues(
	params: readonly ParamDefinition[],
): ParamValues {
	const values: ParamValues = {};
	for (const param of params) {
		values[param.key] = param.default;
	}
	return values;
}

export { DefinitionRegistry };

const BLEND_MODE_OPTIONS: Array<{ value: BlendMode; label: string }> = [
	{ value: "normal", label: "Normal" },
	{ value: "darken", label: "Darken" },
	{ value: "multiply", label: "Multiply" },
	{ value: "color-burn", label: "Color burn" },
	{ value: "lighten", label: "Lighten" },
	{ value: "screen", label: "Screen" },
	{ value: "plus-lighter", label: "Plus lighter" },
	{ value: "color-dodge", label: "Color dodge" },
	{ value: "overlay", label: "Overlay" },
	{ value: "soft-light", label: "Soft light" },
	{ value: "hard-light", label: "Hard light" },
	{ value: "difference", label: "Difference" },
	{ value: "exclusion", label: "Exclusion" },
	{ value: "hue", label: "Hue" },
	{ value: "saturation", label: "Saturation" },
	{ value: "color", label: "Color" },
	{ value: "luminosity", label: "Luminosity" },
];

const visualElementParams: ElementParamDefinition[] = [
	{
		key: "transform.positionX",
		label: "Position X",
		type: "number",
		default: DEFAULTS.element.transform.position.x,
		min: -100_000,
		step: 1,
	},
	{
		key: "transform.positionY",
		label: "Position Y",
		type: "number",
		default: DEFAULTS.element.transform.position.y,
		min: -100_000,
		step: 1,
	},
	{
		key: "transform.scaleX",
		label: "Width",
		type: "number",
		default: DEFAULTS.element.transform.scaleX,
		// Below zero is a mirrored clip.
		min: -MAX_TRANSFORM_SCALE,
		step: 0.01,
		look: { times: 100, unit: "%", slider: [0.1, 10], ratio: true },
	},
	{
		key: "transform.scaleY",
		label: "Height",
		type: "number",
		default: DEFAULTS.element.transform.scaleY,
		// Below zero is a mirrored clip.
		min: -MAX_TRANSFORM_SCALE,
		step: 0.01,
		look: { times: 100, unit: "%", slider: [0.1, 10], ratio: true },
	},
	{
		key: "transform.rotate",
		label: "Turn",
		type: "number",
		default: DEFAULTS.element.transform.rotate,
		min: -360,
		max: 360,
		step: 1,
		look: { unit: "°", slider: [-180, 180] },
	},
	{
		key: "transform.turnY",
		label: "Turn sideways",
		type: "number",
		default: 0,
		min: -360,
		max: 360,
		step: 1,
		look: { unit: "°", slider: [-180, 180] },
	},
	{
		key: "transform.turnX",
		label: "Turn up or down",
		type: "number",
		default: 0,
		min: -360,
		max: 360,
		step: 1,
		look: { unit: "°", slider: [-180, 180] },
	},
	{
		key: "transform.depth",
		label: "Depth",
		type: "number",
		default: 0,
		min: -100_000,
		max: 100_000,
		step: 1,
		look: { slider: [-1500, 3000] },
	},
	{
		key: "motionBlur",
		label: "Motion blur",
		type: "number",
		default: 0,
		min: 0,
		max: 2,
		step: 0.01,
		keyframable: false,
		look: { times: 100, unit: "%" },
	},
	{
		key: "edges",
		label: "Around the picture",
		type: "select",
		default: "none",
		keyframable: false,
		options: [
			{ value: "none", label: "Nothing" },
			{ value: "mirror", label: "Mirrored" },
			{ value: "repeat", label: "Repeated" },
		],
	},
	{
		key: "opacity",
		label: "Opacity",
		type: "number",
		default: DEFAULTS.element.opacity,
		min: 0,
		max: 1,
		step: 0.01,
		look: { times: 100, unit: "%" },
	},
	{
		key: "blendMode",
		label: "Blend mode",
		type: "select",
		default: DEFAULTS.element.blendMode,
		keyframable: false,
		options: BLEND_MODE_OPTIONS,
	},
];

const audioElementParams: ElementParamDefinition[] = [
	{
		key: "volume",
		label: "Volume",
		type: "number",
		default: DEFAULTS.element.volume,
		min: VOLUME_DB_MIN,
		max: VOLUME_DB_MAX,
		step: 0.01,
		look: { unit: " dB" },
	},
	{
		key: "muted",
		label: "Muted",
		type: "boolean",
		default: false,
		keyframable: false,
	},
	{
		key: "audio.fadeIn",
		label: "Fade in (s)",
		type: "number",
		default: 0,
		min: 0,
		max: 10,
		step: 0.1,
		keyframable: false,
	},
	{
		key: "audio.fadeOut",
		label: "Fade out (s)",
		type: "number",
		default: 0,
		min: 0,
		max: 10,
		step: 0.1,
		keyframable: false,
	},
];

const textElementParams: ElementParamDefinition[] = [
	{
		key: "content",
		label: "Content",
		type: "text",
		default: "Default text",
		keyframable: false,
	},
	{
		key: "fontFamily",
		label: "Font",
		type: "font",
		default: "Arial",
		keyframable: false,
	},
	{
		key: "fontSize",
		label: "Font size",
		type: "number",
		default: 15,
		min: 1,
		step: 1,
		look: { slider: [1, 60] },
	},
	{
		key: "color",
		label: "Color",
		type: "color",
		default: "#ffffff",
	},
	{
		key: "textAlign",
		label: "Text align",
		type: "select",
		default: "center",
		keyframable: false,
		options: [
			{ value: "left", label: "Left" },
			{ value: "center", label: "Center" },
			{ value: "right", label: "Right" },
		],
	},
	{
		key: "fontWeight",
		label: "Font weight",
		type: "select",
		default: "normal",
		keyframable: false,
		options: [
			{ value: "normal", label: "Normal" },
			{ value: "bold", label: "Bold" },
		],
	},
	{
		key: "fontStyle",
		label: "Font style",
		type: "select",
		default: "normal",
		keyframable: false,
		options: [
			{ value: "normal", label: "Normal" },
			{ value: "italic", label: "Italic" },
		],
	},
	{
		key: "textDecoration",
		label: "Text decoration",
		type: "select",
		default: "none",
		keyframable: false,
		options: [
			{ value: "none", label: "None" },
			{ value: "underline", label: "Underline" },
			{ value: "line-through", label: "Line through" },
		],
	},
	{
		key: "wrap",
		label: "Keep inside the frame",
		type: "boolean",
		// Texts from before this existed break only where their writer broke them.
		default: false,
		keyframable: false,
	},
	{
		key: "letterSpacing",
		label: "Letter spacing",
		type: "number",
		default: DEFAULTS.text.letterSpacing,
		min: -100,
		step: 0.1,
		look: { slider: [-10, 40] },
	},
	{
		key: "lineHeight",
		label: "Line height",
		type: "number",
		default: DEFAULTS.text.lineHeight,
		min: 0.1,
		step: 0.1,
		look: { slider: [0.5, 3] },
	},
	{
		key: "stroke.width",
		label: "Outline width",
		type: "number",
		default: 0,
		min: 0,
		max: 40,
		step: 0.5,
		keyframable: false,
	},
	{
		key: "stroke.color",
		label: "Outline color",
		type: "color",
		default: "#000000",
		keyframable: false,
	},
	{
		key: "shadow.enabled",
		label: "Shadow",
		type: "boolean",
		default: false,
		keyframable: false,
	},
	{
		key: "shadow.color",
		label: "Shadow color",
		type: "color",
		default: "#000000",
		keyframable: false,
		dependencies: [{ param: "shadow.enabled", equals: true }],
	},
	{
		key: "shadow.blur",
		label: "Shadow blur",
		type: "number",
		default: 20,
		min: 0,
		max: 200,
		step: 1,
		look: { slider: [0, 100] },
		keyframable: false,
		dependencies: [{ param: "shadow.enabled", equals: true }],
	},
	{
		key: "shadow.offsetX",
		label: "Shadow offset X",
		type: "number",
		default: 6,
		min: -100,
		max: 100,
		step: 1,
		look: { slider: [-50, 50] },
		keyframable: false,
		dependencies: [{ param: "shadow.enabled", equals: true }],
	},
	{
		key: "shadow.offsetY",
		label: "Shadow offset Y",
		type: "number",
		default: 6,
		min: -100,
		max: 100,
		step: 1,
		look: { slider: [-50, 50] },
		keyframable: false,
		dependencies: [{ param: "shadow.enabled", equals: true }],
	},
	{
		key: "gradient.enabled",
		label: "Gradient fill",
		type: "boolean",
		default: false,
		keyframable: false,
	},
	{
		key: "gradient.color",
		label: "Gradient second color",
		type: "color",
		default: "#ff4fd8",
		keyframable: false,
		dependencies: [{ param: "gradient.enabled", equals: true }],
	},
	{
		key: "gradient.angle",
		label: "Gradient angle",
		type: "number",
		default: 90,
		min: 0,
		max: 360,
		step: 1,
		look: { unit: "°" },
		keyframable: false,
		dependencies: [{ param: "gradient.enabled", equals: true }],
	},
	{
		key: "glow.enabled",
		label: "Neon glow",
		type: "boolean",
		default: false,
		keyframable: false,
	},
	{
		key: "glow.color",
		label: "Glow color",
		type: "color",
		default: "#00e5ff",
		keyframable: false,
		dependencies: [{ param: "glow.enabled", equals: true }],
	},
	{
		key: "glow.size",
		label: "Glow size",
		type: "number",
		default: 25,
		min: 1,
		max: 100,
		step: 1,
		keyframable: false,
		dependencies: [{ param: "glow.enabled", equals: true }],
	},
	{
		key: "curve.amount",
		label: "Curve",
		type: "number",
		default: 0,
		min: -100,
		max: 100,
		step: 1,
		keyframable: false,
	},
	{
		key: "curve.style",
		label: "Curve style",
		type: "select",
		default: "arc",
		keyframable: false,
		options: [
			{ value: "arc", label: "Arc" },
			{ value: "wave", label: "Wave" },
		],
	},
	{
		key: "extrude.depth",
		label: "3D depth",
		type: "number",
		default: 0,
		min: 0,
		max: 30,
		step: 1,
		keyframable: false,
	},
	{
		key: "extrude.color",
		label: "3D color",
		type: "color",
		default: "#7a1fa2",
		keyframable: false,
	},
	{
		key: "background.enabled",
		label: "Background",
		type: "boolean",
		default: DEFAULTS.text.background.enabled,
		keyframable: false,
	},
	{
		key: "background.color",
		label: "Background color",
		type: "color",
		default: DEFAULTS.text.background.color,
		dependencies: [{ param: "background.enabled", equals: true }],
	},
	{
		key: "background.cornerRadius",
		label: "Background radius",
		type: "number",
		default: DEFAULTS.text.background.cornerRadius,
		min: CORNER_RADIUS_MIN,
		max: CORNER_RADIUS_MAX,
		step: 1,
		dependencies: [{ param: "background.enabled", equals: true }],
	},
	{
		key: "background.paddingX",
		label: "Background padding X",
		type: "number",
		default: DEFAULTS.text.background.paddingX,
		min: 0,
		step: 1,
		look: { slider: [0, 100] },
		dependencies: [{ param: "background.enabled", equals: true }],
	},
	{
		key: "background.paddingY",
		label: "Background padding Y",
		type: "number",
		default: DEFAULTS.text.background.paddingY,
		min: 0,
		step: 1,
		look: { slider: [0, 100] },
		dependencies: [{ param: "background.enabled", equals: true }],
	},
	{
		key: "background.offsetX",
		label: "Background offset X",
		type: "number",
		default: DEFAULTS.text.background.offsetX,
		min: -100_000,
		step: 1,
		look: { slider: [-100, 100] },
		dependencies: [{ param: "background.enabled", equals: true }],
	},
	{
		key: "background.offsetY",
		label: "Background offset Y",
		type: "number",
		default: DEFAULTS.text.background.offsetY,
		min: -100_000,
		step: 1,
		look: { slider: [-100, 100] },
		dependencies: [{ param: "background.enabled", equals: true }],
	},
];

export const elementParamRegistry = new DefinitionRegistry<
	ElementType,
	readonly ElementParamDefinition[]
>("element params");

elementParamRegistry.register({
	key: "video",
	definition: [...visualElementParams, ...audioElementParams],
});
elementParamRegistry.register({ key: "image", definition: visualElementParams });
elementParamRegistry.register({
	key: "text",
	definition: [...textElementParams, ...visualElementParams],
});
elementParamRegistry.register({
	key: "sticker",
	definition: visualElementParams,
});
elementParamRegistry.register({
	key: "graphic",
	definition: visualElementParams,
});
elementParamRegistry.register({ key: "audio", definition: audioElementParams });
elementParamRegistry.register({ key: "effect", definition: [] });

export function getElementParams({
	element,
}: {
	element: TimelineElement;
}): readonly ElementParamDefinition[] {
	// An effect clip's settings are those of its effect.
	if (element.type === "effect") {
		return effectsRegistry.has(element.effectType) ? effectsRegistry.get(element.effectType).params : [];
	}
	return elementParamRegistry.has(element.type)
		? elementParamRegistry.get(element.type)
		: [];
}

export function getBuiltInElementParams({
	type,
}: {
	type: ElementType;
}): readonly ElementParamDefinition[] {
	return elementParamRegistry.has(type) ? elementParamRegistry.get(type) : [];
}

export function getElementParam({
	element,
	key,
}: {
	element: TimelineElement;
	key: string;
}): ElementParamDefinition | null {
	return (
		getElementParams({ element }).find((param) => param.key === key) ?? null
	);
}

export function readElementParamValue({
	element,
	param,
}: {
	element: TimelineElement;
	param: ElementParamDefinition;
}): ParamValue | null {
	if (param.read) {
		return param.read({ element });
	}
	if ("params" in element) {
		return element.params[param.key] ?? param.default;
	}
	return null;
}

export function writeElementParamValue({
	element,
	param,
	value,
}: {
	element: TimelineElement;
	param: ElementParamDefinition;
	value: ParamValue;
}): TimelineElement {
	if (param.write) {
		return param.write({ element, value });
	}
	if ("params" in element) {
		return {
			...element,
			params: {
				...element.params,
				[param.key]: value,
			},
		};
	}
	return element;
}

export function buildElementParamValues({
	element,
}: {
	element: TimelineElement;
}): ParamValues {
	const values: ParamValues = {};
	for (const param of getElementParams({ element })) {
		const value = readElementParamValue({ element, param });
		if (value !== null) {
			values[param.key] = value;
		}
	}
	return values;
}

