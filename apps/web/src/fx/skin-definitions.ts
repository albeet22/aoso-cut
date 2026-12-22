// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Effects for faces: they work on skin and leave eyes, lips, hair and clothes
 * as they are. Skin of every tone keeps to one narrow band of colour, however
 * light or dark it is, so its colour is enough to find it.
 */
import type { FxDefinition } from "./definitions";

const SKIN = /* glsl */ `
const int SKIN_STEPS = 40;

/** 1 on skin, 0 elsewhere, soft in between. */
float skinness(vec3 c) {
	float y = luma(c);
	// Dark skin has as much colour for its lightness as light skin has.
	float share = 0.35 + 0.65 * y;
	float cb = (c.b - y) * 0.564 / share;
	float cr = (c.r - y) * 0.713 / share;
	float red = smoothstep(0.004, 0.034, cr) * (1.0 - smoothstep(0.2, 0.28, cr));
	float yellow = (1.0 - smoothstep(-0.016, 0.012, cb)) * smoothstep(-0.34, -0.24, cb);
	return red * yellow * smoothstep(0.055, 0.13, y);
}

/**
 * The surroundings of a pixel, mixing in only what looks like it: spots and
 * pores melt away, while the edge of an eye or a nose stays. The mask comes
 * back in .a, taken from the whole neighbourhood so it has no speckles.
 */
vec4 softSkin(vec2 uv, vec3 here, float reach) {
	vec3 alike = here;
	float weight = 1.0;
	vec3 around = here;
	for (int i = 1; i <= SKIN_STEPS; i++) {
		float turn = float(i) * 2.399963;
		float far = sqrt(float(i) / float(SKIN_STEPS)) * reach;
		vec3 s = tex(uv + vec2(cos(turn), sin(turn)) * far / u_res).rgb;
		vec3 d = s - here;
		float w = exp(-dot(d, d) * 90.0);
		alike += s * w;
		weight += w;
		around += s;
	}
	around /= float(SKIN_STEPS + 1);
	return vec4(alike / weight, max(skinness(around), skinness(here) * 0.6));
}

float reachOf(float amount) { return max(u_res.x, u_res.y) * mix(0.003, 0.0095, amount); }

/** Lighter, most of all in the middle tones, so highlights don't burn out; it keeps its colour. */
vec3 lift(vec3 c, float by) {
	vec3 light = c + (1.0 - c) * c * by;
	float y = luma(light);
	return clamp(y + (light - y) * (1.0 + by * 0.25), 0.0, 1.0);
}
`;

export const SKIN_FX: FxDefinition[] = [
	{
		id: "skin-retouch",
		name: "Retouch",
		group: "skin",
		keywords: ["retouch", "beauty", "beautify", "face", "skin", "portrait", "selfie", "makeup", "تجميل", "وجه", "بشرة", "سيلفي"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `${SKIN}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec4 soft = softSkin(uv, c.rgb, reachOf(u_amount));
	vec3 done = mix(soft.rgb, c.rgb, 0.18);
	done = lift(done, 0.32 * u_amount);
	return vec4(mix(c.rgb, done, soft.a * min(1.0, 0.35 + u_amount)), c.a);
}`,
	},
	{
		id: "skin-smooth",
		name: "Smooth skin",
		group: "skin",
		keywords: ["smooth", "skin", "face", "soft", "blemish", "beauty", "تنعيم", "بشرة", "وجه", "حبوب"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `${SKIN}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec4 soft = softSkin(uv, c.rgb, reachOf(u_amount));
	vec3 done = mix(soft.rgb, c.rgb, mix(0.3, 0.1, u_amount));
	return vec4(mix(c.rgb, done, soft.a * min(1.0, 0.35 + u_amount)), c.a);
}`,
	},
	{
		id: "skin-glow",
		name: "Glowing skin",
		group: "skin",
		keywords: ["glow", "brighten", "radiant", "skin", "face", "light", "إشراق", "بشرة", "وجه", "إضاءة"],
		animated: false,
		defaultAmount: 0.5,
		glsl: /* glsl */ `${SKIN}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec4 soft = softSkin(uv, c.rgb, reachOf(0.6));
	return vec4(mix(c.rgb, lift(c.rgb, 0.8 * u_amount), soft.a), c.a);
}`,
	},
];
