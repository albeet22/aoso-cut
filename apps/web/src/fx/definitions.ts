// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Clip video effects, rendered by the WebGL2 engine in ./engine.ts.
 *
 * Each effect is a GLSL ES 3.00 function `vec4 fx(vec2 uv)` that returns the
 * output colour (straight alpha) for a texture coordinate. Shared helpers and
 * uniforms come from FX_HEADER:
 *   u_tex    source frame          u_res    frame size in px
 *   u_time   seconds into the clip u_amount strength, 0..1
 * Texture coordinates have their origin at the bottom-left.
 */

/** "key" effects (chroma key) are not listed in the effects grid; they have their own tab. */
import { MORE_FX } from "./more-definitions";
import { LIBRARY_FX } from "./library-definitions";
import { EXTRA_FX } from "./extra-definitions";
import { OVERLAY_FX, OVERLAY_MEMBERS } from "./overlay-definitions";
import { SKIN_FX } from "./skin-definitions";

export type FxGroup = "overlay" | "skin" | "party" | "retro" | "glitch" | "distort" | "light" | "stylize" | "motion" | "frame" | "key";

export interface FxDefinition {
	id: string;
	name: string;
	group: FxGroup;
	keywords: string[];
	/** Re-rendered every frame even on a still image. */
	animated: boolean;
	defaultAmount: number;
	glsl: string;
}

export interface ClipFx {
	id: string;
	type: string;
	/** 0..1 */
	amount: number;
	enabled: boolean;
	/** Seconds on this effect's own clock (effect clips); defaults to the clip's. */
	time?: number;
	/** Key colour as #rrggbb (chroma key). */
	color?: string;
	/** Edge softness, 0..1 (chroma key). */
	soft?: number;
	/** Colour spill removal, 0..1 (chroma key). */
	spill?: number;
	/** Area the effect is limited to (privacy blur). */
	region?: FxRegion;
}

/**
 * Centre (0..1, from the top-left of the frame) and size as fractions of the
 * frame width. `follow` moves the centre with the clip's tracked object.
 */
export interface FxRegion {
	x: number;
	y: number;
	w: number;
	h: number;
	oval?: boolean;
	follow?: boolean;
}

export const FX_GROUPS: Array<{ key: FxGroup; title: string }> = [
	{ key: "overlay", title: "Overlays" },
	{ key: "skin", title: "Skin" },
	{ key: "party", title: "Party" },
	{ key: "retro", title: "Retro" },
	{ key: "glitch", title: "Glitch" },
	{ key: "distort", title: "Distort" },
	{ key: "light", title: "Light" },
	{ key: "stylize", title: "Stylize" },
	{ key: "motion", title: "Motion" },
	{ key: "frame", title: "Frame & split" },
];

export const FX_HEADER = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_time;
uniform float u_amount;
uniform vec3 u_color;
uniform float u_soft;
uniform float u_spill;
uniform vec4 u_region;
uniform float u_oval;
in vec2 v_uv;
out vec4 outColor;

const float PI = 3.14159265;

/** 1 inside u_region (centre xy, size zw in frame-width units), soft edge. */
float inRegion(vec2 uv) {
	vec2 d = (uv - u_region.xy) * vec2(1.0, u_res.y / u_res.x);
	vec2 q = d / max(u_region.zw * 0.5, vec2(1e-4));
	float r = u_oval > 0.5 ? length(q) : max(abs(q.x), abs(q.y));
	return 1.0 - smoothstep(0.9, 1.0, r);
}

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}
float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	float a = hash(i);
	float b = hash(i + vec2(1.0, 0.0));
	float c = hash(i + vec2(0.0, 1.0));
	float d = hash(i + vec2(1.0, 1.0));
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec4 tex(vec2 uv) { return texture(u_tex, clamp(uv, vec2(0.0), vec2(1.0))); }
vec3 hueShift(vec3 c, float a) {
	const vec3 k = vec3(0.57735);
	float ca = cos(a);
	return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float sobel(vec2 uv) {
	vec2 px = 1.0 / u_res;
	float tl = luma(tex(uv + px * vec2(-1.0, 1.0)).rgb);
	float t = luma(tex(uv + px * vec2(0.0, 1.0)).rgb);
	float tr = luma(tex(uv + px * vec2(1.0, 1.0)).rgb);
	float l = luma(tex(uv + px * vec2(-1.0, 0.0)).rgb);
	float r = luma(tex(uv + px * vec2(1.0, 0.0)).rgb);
	float bl = luma(tex(uv + px * vec2(-1.0, -1.0)).rgb);
	float b = luma(tex(uv + px * vec2(0.0, -1.0)).rgb);
	float br = luma(tex(uv + px * vec2(1.0, -1.0)).rgb);
	float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
	float gy = -bl - 2.0 * b - br + tl + 2.0 * t + tr;
	return length(vec2(gx, gy));
}
vec2 aspect() { return vec2(u_res.x / max(u_res.y, 1.0), 1.0); }
`;

const BASE_FX: FxDefinition[] = [
	// ----------------------------------------------------------------- retro
	{
		id: "vhs",
		name: "VHS",
		group: "retro",
		keywords: ["vhs", "tape", "retro", "90s", "analog"],
		animated: true,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = u_amount;
	float t = u_time;
	// Horizontal wobble, stronger in a band that rolls up the frame.
	float band = smoothstep(0.08, 0.0, abs(fract(uv.y - t * 0.15) - 0.5) - 0.42);
	uv.x += (noise(vec2(uv.y * 40.0, t * 6.0)) - 0.5) * 0.004 * a + band * 0.012 * a;
	float shift = 0.006 * a;
	vec4 c = tex(uv);
	c.r = tex(uv + vec2(shift, 0.0)).r;
	c.b = tex(uv - vec2(shift, 0.0)).b;
	float scan = 0.5 + 0.5 * sin(uv.y * u_res.y * 1.2);
	c.rgb *= 1.0 - 0.18 * a * scan;
	c.rgb += (hash(uv * u_res + fract(t * 13.0) * 91.0) - 0.5) * 0.14 * a;
	c.rgb += band * 0.08 * a;
	c.rgb = mix(c.rgb, c.rgb * vec3(1.06, 1.0, 0.9), a);
	return c;
}`,
	},
	{
		id: "old-film",
		name: "Old film",
		group: "retro",
		keywords: ["old", "film", "vintage", "sepia", "scratches", "movie"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = u_amount;
	float t = u_time;
	float frame = floor(t * 18.0);
	vec2 jitter = (vec2(hash(vec2(frame, 1.0)), hash(vec2(frame, 2.0))) - 0.5) * 0.004 * a;
	vec4 c = tex(uv + jitter);
	float l = luma(c.rgb);
	vec3 sepia = vec3(l * 1.07, l * 0.86, l * 0.62);
	c.rgb = mix(c.rgb, sepia, a);
	c.rgb += (hash(uv * u_res + frame) - 0.5) * 0.2 * a;
	// Scratches: thin vertical lines that move between frames.
	for (int i = 0; i < 3; i++) {
		float fi = float(i);
		float x = hash(vec2(frame, fi * 7.0));
		float show = step(0.55, hash(vec2(frame, fi * 3.0 + 9.0)));
		float line = smoothstep(0.0015, 0.0, abs(uv.x - x));
		c.rgb = mix(c.rgb, vec3(0.92), line * show * a * 0.7);
	}
	c.rgb *= 1.0 - 0.12 * a * hash(vec2(frame, 5.0));
	float v = length((uv - 0.5) * 1.35);
	c.rgb *= mix(1.0, 1.0 - smoothstep(0.45, 1.0, v), a);
	return c;
}`,
	},
	{
		id: "film-grain",
		name: "Film grain",
		group: "retro",
		keywords: ["grain", "noise", "film", "texture"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float n = hash(floor(uv * u_res) + fract(u_time * 24.0) * 173.0) - 0.5;
	float weight = 1.0 - abs(luma(c.rgb) - 0.5) * 1.2;
	c.rgb += n * 0.3 * u_amount * weight;
	return c;
}`,
	},
	{
		id: "scanlines",
		name: "Scanlines",
		group: "retro",
		keywords: ["scanlines", "tv", "monitor", "lines"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float line = 0.5 + 0.5 * sin(uv.y * u_res.y * PI / 2.0);
	c.rgb *= 1.0 - 0.45 * u_amount * line;
	return c;
}`,
	},
	{
		id: "crt",
		name: "CRT TV",
		group: "retro",
		keywords: ["crt", "tv", "old tv", "curved", "monitor"],
		animated: false,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = u_amount;
	vec2 p = uv * 2.0 - 1.0;
	p *= 1.0 + a * 0.12 * dot(p.yx, p.yx);
	vec2 q = p * 0.5 + 0.5;
	if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
	vec4 c = tex(q);
	float px = floor(q.x * u_res.x);
	vec3 mask = vec3(mod(px, 3.0) == 0.0 ? 1.0 : 0.75, mod(px, 3.0) == 1.0 ? 1.0 : 0.75, mod(px, 3.0) == 2.0 ? 1.0 : 0.75);
	c.rgb = mix(c.rgb, c.rgb * mask * 1.15, a);
	c.rgb *= 1.0 - 0.3 * a * (0.5 + 0.5 * sin(q.y * u_res.y * PI / 2.0));
	c.rgb *= mix(1.0, 1.0 - smoothstep(0.6, 1.4, length(p)), a);
	return c;
}`,
	},
	// ---------------------------------------------------------------- glitch
	{
		id: "rgb-split",
		name: "RGB split",
		group: "glitch",
		keywords: ["rgb", "chromatic", "aberration", "split", "color shift"],
		animated: false,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 off = vec2(0.015, 0.004) * u_amount;
	vec4 r = tex(uv + off);
	vec4 g = tex(uv);
	vec4 b = tex(uv - off);
	return vec4(r.r, g.g, b.b, max(max(r.a, g.a), b.a));
}`,
	},
	{
		id: "glitch",
		name: "Glitch",
		group: "glitch",
		keywords: ["glitch", "digital", "error", "broken", "distortion"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = u_amount;
	float t = floor(u_time * 12.0);
	float burst = step(0.45, hash(vec2(floor(u_time * 3.0), 3.0)));
	float rows = 10.0 + 20.0 * hash(vec2(t, 8.0));
	float row = floor(uv.y * rows);
	float hit = step(1.0 - 0.45 * a, hash(vec2(row, t))) * burst;
	uv.x += hit * (hash(vec2(row, t + 1.0)) - 0.5) * 0.25 * a;
	float shift = (0.004 + hit * 0.03) * a;
	vec4 c = tex(uv);
	c.r = tex(uv + vec2(shift, 0.0)).r;
	c.b = tex(uv - vec2(shift, 0.0)).b;
	// Occasional colour-channel swap on hit rows.
	if (hit > 0.5 && hash(vec2(row, t + 4.0)) > 0.6) c.rgb = c.gbr;
	return c;
}`,
	},
	{
		id: "digital-noise",
		name: "Static",
		group: "glitch",
		keywords: ["static", "noise", "tv", "snow", "signal"],
		animated: true,
		defaultAmount: 0.45,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float n = hash(floor(uv * u_res / 2.0) + fract(u_time * 30.0) * 311.0);
	float bar = smoothstep(0.03, 0.0, abs(fract(uv.y * 0.7 + u_time * 0.9) - 0.5) - 0.45);
	c.rgb = mix(c.rgb, vec3(n), u_amount * (0.55 + 0.4 * bar));
	return c;
}`,
	},
	{
		id: "privacy-blur",
		name: "Privacy blur",
		group: "key",
		keywords: ["privacy", "blur", "hide", "face"],
		animated: false,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 base = tex(uv);
	float m = inRegion(uv);
	if (m <= 0.0) return base;
	// Blur radius follows the area's size, so faces stay unrecognisable at any resolution.
	float radius = u_region.z * mix(0.06, 0.3, u_amount);
	vec2 r = vec2(radius, radius * u_res.x / u_res.y);
	vec4 sum = vec4(0.0);
	float n = 0.0;
	for (int i = -4; i <= 4; i++) {
		for (int j = -4; j <= 4; j++) {
			sum += tex(uv + vec2(float(i), float(j)) * r / 4.0);
			n += 1.0;
		}
	}
	return mix(base, sum / n, m);
}`,
	},
	{
		id: "privacy-pixelate",
		name: "Privacy mosaic",
		group: "key",
		keywords: ["privacy", "mosaic", "pixelate", "hide", "face"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 base = tex(uv);
	float m = inRegion(uv);
	if (m <= 0.0) return base;
	// About 12 blocks across the area at low strength, 4 at full.
	float cell = max(2.0, u_region.z * u_res.x / mix(12.0, 4.0, u_amount));
	vec2 g = (floor(uv * u_res / cell) + 0.5) * cell / u_res;
	return mix(base, tex(g), m);
}`,
	},
	{
		id: "pixelate",
		name: "Pixelate",
		group: "glitch",
		keywords: ["pixel", "pixelate", "mosaic", "8bit", "censor"],
		animated: false,
		defaultAmount: 0.4,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float cell = mix(2.0, 70.0, u_amount * u_amount) * (u_res.x / 1920.0);
	cell = max(cell, 1.0);
	vec2 g = (floor(uv * u_res / cell) + 0.5) * cell / u_res;
	return tex(g);
}`,
	},
	// --------------------------------------------------------------- distort
	{
		id: "fisheye",
		name: "Fisheye",
		group: "distort",
		keywords: ["fisheye", "bulge", "lens", "bubble"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 asp = aspect();
	vec2 p = (uv - 0.5) * asp;
	float r = length(p);
	float k = u_amount * 1.4;
	vec2 q = p * (1.0 - k * max(0.0, 0.55 - r) * 1.2);
	return tex(q / asp + 0.5);
}`,
	},
	{
		id: "wave",
		name: "Wave",
		group: "distort",
		keywords: ["wave", "water", "wobble", "underwater", "liquid"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = u_amount;
	uv.x += sin(uv.y * 16.0 + u_time * 3.5) * 0.012 * a;
	uv.y += cos(uv.x * 12.0 + u_time * 2.7) * 0.008 * a;
	return tex(uv);
}`,
	},
	{
		id: "swirl",
		name: "Swirl",
		group: "distort",
		keywords: ["swirl", "twist", "whirl", "spiral"],
		animated: false,
		defaultAmount: 0.3,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 asp = aspect();
	vec2 p = (uv - 0.5) * asp;
	float r = length(p);
	float ang = u_amount * 5.0 * (1.0 - smoothstep(0.0, 0.6, r));
	float s = sin(ang);
	float c = cos(ang);
	p = mat2(c, -s, s, c) * p;
	return tex(p / asp + 0.5);
}`,
	},
	{
		id: "ripple",
		name: "Ripple",
		group: "distort",
		keywords: ["ripple", "drop", "water", "rings"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 asp = aspect();
	vec2 p = (uv - 0.5) * asp;
	float d = length(p);
	vec2 dir = d > 0.0001 ? p / d : vec2(0.0);
	float w = sin(d * 45.0 - u_time * 7.0) * 0.012 * u_amount * (1.0 - smoothstep(0.2, 0.9, d));
	return tex((p + dir * w) / asp + 0.5);
}`,
	},
	{
		id: "mirror",
		name: "Mirror",
		group: "distort",
		keywords: ["mirror", "symmetry", "reflect", "flip"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 m = uv;
	if (m.x > 0.5) m.x = 1.0 - m.x;
	return mix(tex(uv), tex(m), u_amount);
}`,
	},
	{
		id: "kaleidoscope",
		name: "Kaleidoscope",
		group: "distort",
		keywords: ["kaleidoscope", "mandala", "symmetry", "trippy"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 asp = aspect();
	vec2 p = (uv - 0.5) * asp;
	float n = floor(mix(3.0, 10.0, u_amount));
	float seg = 2.0 * PI / n;
	float a = atan(p.y, p.x) + u_time * 0.25;
	a = mod(a, seg);
	a = abs(a - seg * 0.5);
	float r = length(p);
	vec2 q = vec2(cos(a), sin(a)) * r;
	return tex(q / asp + 0.5);
}`,
	},
	// ----------------------------------------------------------------- light
	{
		id: "vignette",
		name: "Vignette",
		group: "light",
		keywords: ["vignette", "dark edges", "frame", "cinematic"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float d = length((uv - 0.5) * vec2(1.0, 0.9)) * 1.42;
	c.rgb *= 1.0 - smoothstep(0.35, 1.05, d) * u_amount;
	return c;
}`,
	},
	{
		id: "glow",
		name: "Glow",
		group: "light",
		keywords: ["glow", "bloom", "dreamy", "soft light", "shine"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 px = 1.0 / u_res * (u_res.x / 1920.0) * 2.0;
	vec3 sum = vec3(0.0);
	float total = 0.0;
	for (int i = 0; i < 16; i++) {
		float a = float(i) / 16.0 * 2.0 * PI;
		for (int j = 1; j <= 3; j++) {
			float r = float(j) * 7.0;
			vec3 s = tex(uv + vec2(cos(a), sin(a)) * px * r).rgb;
			sum += max(s - 0.55, 0.0) * (4.0 - float(j));
			total += 4.0 - float(j);
		}
	}
	c.rgb += sum / total * 2.6 * u_amount;
	return c;
}`,
	},
	{
		id: "light-leak",
		name: "Light leak",
		group: "light",
		keywords: ["light leak", "warm", "flare", "sunlight", "film"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float t = u_time * 0.35;
	vec2 p1 = vec2(0.1 + 0.2 * sin(t), 0.8 + 0.15 * cos(t * 1.3));
	vec2 p2 = vec2(0.95 + 0.1 * cos(t * 0.8), 0.25 + 0.2 * sin(t * 1.1));
	vec3 leak = vec3(1.0, 0.45, 0.15) * smoothstep(0.75, 0.0, length((uv - p1) * vec2(1.0, 1.6)));
	leak += vec3(1.0, 0.25, 0.55) * smoothstep(0.6, 0.0, length((uv - p2) * vec2(1.4, 1.0)));
	leak *= 0.85 + 0.15 * sin(u_time * 2.0);
	vec3 screen = 1.0 - (1.0 - c.rgb) * (1.0 - leak);
	c.rgb = mix(c.rgb, screen, u_amount);
	return c;
}`,
	},
	{
		id: "sharpen",
		name: "Sharpen",
		group: "light",
		keywords: ["sharpen", "crisp", "detail", "clarity"],
		animated: false,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 px = 1.0 / u_res;
	vec4 c = tex(uv);
	vec3 blur = (tex(uv + vec2(px.x, 0.0)).rgb + tex(uv - vec2(px.x, 0.0)).rgb + tex(uv + vec2(0.0, px.y)).rgb + tex(uv - vec2(0.0, px.y)).rgb) * 0.25;
	c.rgb = clamp(c.rgb + (c.rgb - blur) * u_amount * 2.5, 0.0, 1.0);
	return c;
}`,
	},
	{
		id: "flash",
		name: "Beat flash",
		group: "light",
		keywords: ["flash", "strobe", "beat", "party", "blink"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float f = pow(1.0 - fract(u_time * 2.0), 6.0);
	c.rgb += f * 0.7 * u_amount;
	return c;
}`,
	},
	// --------------------------------------------------------------- stylize
	{
		id: "halftone",
		name: "Halftone",
		group: "stylize",
		keywords: ["halftone", "dots", "comic", "print", "pop art"],
		animated: false,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 base = tex(uv);
	float cell = 9.0 * max(u_res.x / 1920.0, 0.5);
	float ang = 0.785;
	mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
	vec2 p = rot * (uv * u_res);
	vec2 center = (floor(p / cell) + 0.5) * cell;
	vec2 cuv = (inverse(rot) * center) / u_res;
	vec4 s = tex(cuv);
	float r = (1.0 - luma(s.rgb)) * 0.62 * cell;
	float dotMask = smoothstep(r + 0.8, r - 0.8, length(p - center));
	vec3 col = mix(vec3(0.98, 0.96, 0.9), s.rgb * 0.85, dotMask);
	return vec4(mix(base.rgb, col, u_amount), base.a);
}`,
	},
	{
		id: "comic",
		name: "Comic",
		group: "stylize",
		keywords: ["comic", "cartoon", "posterize", "ink", "anime"],
		animated: false,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float levels = mix(10.0, 4.0, u_amount);
	vec3 poster = floor(c.rgb * levels + 0.5) / levels;
	poster = mix(vec3(luma(poster)), poster, 1.25);
	float e = smoothstep(0.25, 0.6, sobel(uv));
	vec3 col = mix(poster, vec3(0.05), e);
	return vec4(mix(c.rgb, col, u_amount), c.a);
}`,
	},
	{
		id: "neon-edges",
		name: "Neon edges",
		group: "stylize",
		keywords: ["neon", "edges", "outline", "glow", "cyber"],
		animated: true,
		defaultAmount: 0.85,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float e = smoothstep(0.1, 0.5, sobel(uv));
	vec3 neon = hueShift(vec3(1.0, 0.2, 0.6), uv.x * 3.0 + uv.y * 2.0 + u_time * 1.5) * e * 1.6;
	vec3 col = c.rgb * 0.12 + neon;
	return vec4(mix(c.rgb, col, u_amount), c.a);
}`,
	},
	{
		id: "sketch",
		name: "Sketch",
		group: "stylize",
		keywords: ["sketch", "pencil", "drawing", "lines", "art"],
		animated: false,
		defaultAmount: 0.85,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float e = sobel(uv);
	float shade = luma(c.rgb);
	float hatch = step(0.5, fract((uv.x + uv.y) * u_res.y / 6.0)) * step(shade, 0.35) * 0.25;
	float pencil = clamp(1.0 - e * 1.6 - hatch, 0.0, 1.0);
	vec3 paper = vec3(0.97, 0.96, 0.93) - (hash(uv * u_res) * 0.05);
	vec3 col = paper * pencil;
	return vec4(mix(c.rgb, col, u_amount), c.a);
}`,
	},
	{
		id: "duotone",
		name: "Duotone",
		group: "stylize",
		keywords: ["duotone", "two tone", "gradient map", "poster"],
		animated: false,
		defaultAmount: 0.9,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = smoothstep(0.05, 0.95, luma(c.rgb));
	vec3 col = mix(vec3(0.16, 0.05, 0.45), vec3(1.0, 0.55, 0.35), l);
	return vec4(mix(c.rgb, col, u_amount), c.a);
}`,
	},
	{
		id: "invert",
		name: "Invert",
		group: "stylize",
		keywords: ["invert", "negative", "reverse colors"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	return vec4(mix(c.rgb, 1.0 - c.rgb, u_amount), c.a);
}`,
	},
	{
		id: "rainbow",
		name: "Rainbow",
		group: "stylize",
		keywords: ["rainbow", "hue", "color cycle", "psychedelic"],
		animated: true,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 shifted = hueShift(c.rgb, u_time * 2.0 + uv.y * 2.0);
	return vec4(mix(c.rgb, shifted, u_amount), c.a);
}`,
	},
	// ---------------------------------------------------------------- motion
	{
		id: "shake",
		name: "Camera shake",
		group: "motion",
		keywords: ["shake", "camera", "handheld", "earthquake", "impact"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = u_amount;
	vec2 off = vec2(noise(vec2(u_time * 9.0, 1.0)), noise(vec2(u_time * 9.0, 7.0))) - 0.5;
	float zoom = 1.0 + 0.06 * a;
	return tex((uv - 0.5) / zoom + 0.5 + off * 0.05 * a);
}`,
	},
	{
		id: "zoom-pulse",
		name: "Zoom pulse",
		group: "motion",
		keywords: ["zoom", "pulse", "beat", "bounce", "music"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float beat = pow(1.0 - fract(u_time * 2.0), 4.0);
	float s = 1.0 + 0.12 * u_amount * beat;
	return tex((uv - 0.5) / s + 0.5);
}`,
	},
	{
		id: "zoom-blur",
		name: "Zoom blur",
		group: "motion",
		keywords: ["zoom blur", "radial", "speed", "warp", "rush"],
		animated: false,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 dir = uv - 0.5;
	vec4 sum = vec4(0.0);
	for (int i = 0; i < 16; i++) {
		float k = 1.0 - float(i) / 16.0 * 0.12 * u_amount;
		sum += tex(0.5 + dir * k);
	}
	return sum / 16.0;
}`,
	},
	{
		id: "motion-trail",
		name: "Speed lines",
		group: "motion",
		keywords: ["speed", "lines", "anime", "action", "fast"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = (uv - 0.5) * aspect();
	float ang = atan(p.y, p.x);
	float r = length(p);
	float frame = floor(u_time * 12.0);
	float rays = step(0.82, hash(vec2(floor(ang * 60.0), frame)));
	float mask = rays * smoothstep(0.25, 0.75, r);
	c.rgb = mix(c.rgb, vec3(1.0), mask * u_amount * 0.85);
	return c;
}`,
	},

	// ----------------------------------------------------------------- party
	{
		id: "snow",
		name: "Snow",
		group: "party",
		keywords: ["snow", "winter", "christmas", "flakes", "cold"],
		animated: true,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
float flakeLayer(vec2 uv, float scale, float speed, float t) {
	vec2 p = uv * scale;
	p.y += t * speed;
	p.x += sin(p.y * 0.7 + t) * 0.3;
	vec2 cell = floor(p);
	vec2 f = fract(p) - 0.5;
	float h = hash(cell);
	vec2 off = vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5;
	float r = 0.06 + 0.08 * h;
	return step(0.55, h) * smoothstep(r, r * 0.3, length(f - off * 0.6));
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = uv * aspect();
	p.y = 1.0 - p.y;
	float s = flakeLayer(p, 9.0, 0.9, u_time) + flakeLayer(p, 16.0, 1.4, u_time) * 0.8 + flakeLayer(p, 28.0, 2.0, u_time) * 0.6;
	c.rgb = mix(c.rgb, vec3(1.0), clamp(s, 0.0, 1.0) * u_amount);
	return c;
}`,
	},
	{
		id: "rain",
		name: "Rain",
		group: "party",
		keywords: ["rain", "storm", "drops", "sad", "weather"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float streak = 0.0;
	for (int l = 0; l < 2; l++) {
		float fl = float(l);
		vec2 p = uv * aspect() * vec2(70.0 + fl * 40.0, 3.0 + fl);
		p.x += p.y * 0.25;
		vec2 q = p + vec2(0.0, u_time * (10.0 + fl * 4.0));
		vec2 cell = floor(q);
		vec2 f = fract(q);
		float h = hash(cell + fl * 31.0);
		streak += step(0.55, h) * smoothstep(0.22, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.6, f.y) * (1.0 - f.y) * (1.0 - fl * 0.4);
	}
	c.rgb = mix(c.rgb * (1.0 - 0.2 * u_amount), vec3(0.88, 0.93, 1.0), clamp(streak * 1.6, 0.0, 1.0) * u_amount);
	return c;
}`,
	},
	{
		id: "sparkles",
		name: "Sparkles",
		group: "party",
		keywords: ["sparkle", "glitter", "stars", "twinkle", "magic", "shine"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = uv * aspect() * 10.0;
	vec2 cell = floor(p);
	vec2 f = fract(p) - 0.5;
	float h = hash(cell);
	vec2 off = (vec2(hash(cell + 1.3), hash(cell + 9.1)) - 0.5) * 0.6;
	vec2 d = f - off;
	float tw = pow(max(0.0, sin(u_time * (2.0 + 3.0 * h) + h * 40.0)), 8.0);
	float star = (0.02 / (abs(d.x) + 0.02) * 0.02 / (abs(d.y) + 0.02)) * 6.0;
	star += smoothstep(0.06, 0.0, length(d)) * 1.5;
	float s = step(0.6, h) * star * tw;
	c.rgb += vec3(1.0, 0.95, 0.8) * clamp(s, 0.0, 1.5) * u_amount;
	return c;
}`,
	},
	{
		id: "bokeh",
		name: "Bokeh lights",
		group: "party",
		keywords: ["bokeh", "lights", "blur", "dreamy", "romantic", "circles"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 add = vec3(0.0);
	vec2 asp = aspect();
	for (int i = 0; i < 18; i++) {
		float fi = float(i);
		vec2 pos = vec2(hash(vec2(fi, 1.0)), hash(vec2(fi, 2.0)));
		pos += vec2(sin(u_time * 0.3 + fi), cos(u_time * 0.25 + fi * 1.7)) * 0.05;
		float r = 0.04 + 0.07 * hash(vec2(fi, 3.0));
		float d = length((uv - pos) * asp);
		float disc = smoothstep(r, r * 0.85, d) * (0.6 + 0.4 * smoothstep(r * 0.6, r, d));
		vec3 col = hueShift(vec3(1.0, 0.6, 0.3), fi * 0.9);
		add += col * disc * (0.35 + 0.25 * sin(u_time + fi));
	}
	c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - add * u_amount);
	return c;
}`,
	},
	{
		id: "confetti",
		name: "Confetti",
		group: "party",
		keywords: ["confetti", "party", "celebrate", "birthday", "win"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = uv * aspect();
	p.y = 1.0 - p.y;
	vec4 acc = vec4(0.0);
	for (int layer = 0; layer < 3; layer++) {
		float fl = float(layer);
		float sc = 8.0 + fl * 5.0;
		vec2 q = p * sc;
		q.y += u_time * (1.2 + fl * 0.5);
		q.x += sin(q.y * 0.8 + fl) * 0.4;
		vec2 cell = floor(q);
		vec2 f = fract(q) - 0.5;
		float h = hash(cell + fl * 17.0);
		if (h < 0.55) continue;
		float ang = u_time * (2.0 + h * 4.0) + h * 30.0;
		mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
		vec2 d = rot * (f - (vec2(hash(cell + 2.0), hash(cell + 5.0)) - 0.5) * 0.5);
		float piece = step(abs(d.x), 0.16) * step(abs(d.y), 0.06 + 0.05 * abs(sin(ang)));
		vec3 col = hueShift(vec3(1.0, 0.2, 0.3), h * 25.0);
		acc = max(acc, vec4(col, piece));
	}
	c.rgb = mix(c.rgb, acc.rgb, acc.a * u_amount);
	return c;
}`,
	},
	{
		id: "hearts",
		name: "Floating hearts",
		group: "party",
		keywords: ["hearts", "love", "valentine", "romantic", "cute"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
float heartShape(vec2 p) {
	p.y = -p.y + 0.25;
	p *= 1.3;
	float a = atan(p.x, p.y) / PI;
	float r = length(p);
	float h = abs(a);
	float d = (13.0 * h - 22.0 * h * h + 10.0 * h * h * h) / (6.0 - 5.0 * h);
	return smoothstep(d * 0.5 + 0.02, d * 0.5 - 0.02, r);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = uv * aspect() * 4.5;
	p.y -= u_time * 0.8;
	p.x += sin(p.y * 0.9) * 0.25;
	vec2 cell = floor(p);
	vec2 f = fract(p) - 0.5;
	float h = hash(cell);
	if (h > 0.45) {
		float s = heartShape((f - (vec2(hash(cell + 4.0), 0.0) - vec2(0.5, 0.0)) * 0.4) / (0.55 + 0.3 * h));
		vec3 col = mix(vec3(1.0, 0.25, 0.45), vec3(1.0, 0.55, 0.75), hash(cell + 2.0));
		c.rgb = mix(c.rgb, col, s * u_amount * 0.95);
	}
	return c;
}`,
	},
	{
		id: "dust",
		name: "Floating dust",
		group: "party",
		keywords: ["dust", "particles", "air", "light", "cinematic"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float s = 0.0;
	for (int l = 0; l < 2; l++) {
		float fl = float(l);
		vec2 p = uv * aspect() * (14.0 + fl * 10.0);
		p += vec2(u_time * (0.15 + fl * 0.1), sin(u_time * 0.3 + fl) * 0.5);
		vec2 cell = floor(p);
		vec2 f = fract(p) - 0.5;
		float h = hash(cell + fl * 9.0);
		vec2 off = (vec2(hash(cell + 2.2), hash(cell + 6.6)) - 0.5) * 0.7;
		s += step(0.7, h) * smoothstep(0.1, 0.0, length(f - off)) * (0.5 + 0.5 * sin(u_time * 2.0 + h * 20.0));
	}
	c.rgb += vec3(1.0, 0.95, 0.85) * s * u_amount * 0.8;
	return c;
}`,
	},
	// ---------------------------------------------------------- more looks
	{
		id: "color-pop",
		name: "Color pop",
		group: "stylize",
		keywords: ["color pop", "splash", "selective color", "red", "black white"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = luma(c.rgb);
	float redness = clamp((c.r - max(c.g, c.b)) * 3.0, 0.0, 1.0);
	vec3 col = mix(vec3(l), c.rgb * 1.1, redness);
	return vec4(mix(c.rgb, col, u_amount), c.a);
}`,
	},
	{
		id: "thermal",
		name: "Thermal",
		group: "stylize",
		keywords: ["thermal", "heat", "infrared", "predator", "camera"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec3 heat(float t) {
	t = clamp(t, 0.0, 1.0);
	vec3 a = vec3(0.05, 0.0, 0.3);
	vec3 b = vec3(0.6, 0.0, 0.7);
	vec3 cc = vec3(1.0, 0.3, 0.0);
	vec3 d = vec3(1.0, 0.9, 0.1);
	vec3 e = vec3(1.0);
	if (t < 0.25) return mix(a, b, t / 0.25);
	if (t < 0.5) return mix(b, cc, (t - 0.25) / 0.25);
	if (t < 0.8) return mix(cc, d, (t - 0.5) / 0.3);
	return mix(d, e, (t - 0.8) / 0.2);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	return vec4(mix(c.rgb, heat(luma(c.rgb)), u_amount), c.a);
}`,
	},
	{
		id: "night-vision",
		name: "Night vision",
		group: "stylize",
		keywords: ["night vision", "green", "military", "spy", "camera"],
		animated: true,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = luma(c.rgb) * 1.6;
	l += (hash(uv * u_res + fract(u_time * 20.0) * 50.0) - 0.5) * 0.25;
	vec3 col = vec3(0.1, 1.0, 0.25) * l;
	col *= 0.85 + 0.15 * sin(uv.y * u_res.y * 1.5);
	col *= 1.0 - smoothstep(0.35, 0.75, length((uv - 0.5) * aspect() * 0.9));
	return vec4(mix(c.rgb, col, u_amount), c.a);
}`,
	},
	{
		id: "xray",
		name: "X-ray",
		group: "stylize",
		keywords: ["xray", "x-ray", "skeleton", "scan", "negative blue"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = 1.0 - luma(c.rgb);
	float e = sobel(uv);
	vec3 col = vec3(0.55, 0.8, 1.0) * (l * 0.9 + e * 0.8);
	return vec4(mix(c.rgb, col, u_amount), c.a);
}`,
	},
	{
		id: "bw-flash",
		name: "B&W flash",
		group: "light",
		keywords: ["black white", "flash", "beat", "strobe", "music"],
		animated: true,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float on = step(0.5, fract(u_time * 2.0));
	vec3 bw = vec3(luma(c.rgb));
	bw = (bw - 0.5) * 1.4 + 0.5;
	return vec4(mix(c.rgb, bw, on * u_amount), c.a);
}`,
	},
	{
		id: "sunbeams",
		name: "Sun rays",
		group: "light",
		keywords: ["sun", "rays", "god rays", "light beams", "warm"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 src = vec2(0.85, 1.05);
	vec2 d = uv - src;
	float ang = atan(d.y, d.x);
	float rays = 0.5 + 0.5 * sin(ang * 22.0 + u_time * 0.6) * sin(ang * 9.0 - u_time * 0.4);
	float fall = smoothstep(1.3, 0.0, length(d * vec2(1.0, 0.8)));
	vec3 light = vec3(1.0, 0.85, 0.55) * rays * fall * 0.6;
	c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - light * u_amount);
	return c;
}`,
	},
	{
		id: "tilt-shift",
		name: "Tilt shift",
		group: "light",
		keywords: ["tilt shift", "miniature", "toy", "focus", "blur edges"],
		animated: false,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float band = smoothstep(0.12, 0.42, abs(uv.y - 0.5)) * u_amount;
	vec2 px = 1.0 / u_res * (u_res.x / 1920.0) * 2.5;
	vec4 sum = vec4(0.0);
	float total = 0.0;
	for (int i = -6; i <= 6; i++) {
		for (int j = -2; j <= 2; j++) {
			vec2 o = vec2(float(i), float(j) * 3.0) * px * band * 2.0;
			sum += tex(uv + o);
			total += 1.0;
		}
	}
	vec4 c = sum / total;
	c.rgb = mix(c.rgb, (c.rgb - 0.5) * 1.15 + 0.5, u_amount);
	c.rgb = mix(vec3(luma(c.rgb)), c.rgb, 1.0 + 0.3 * u_amount);
	return c;
}`,
	},
	{
		id: "directional-blur",
		name: "Motion blur",
		group: "motion",
		keywords: ["motion blur", "directional", "speed", "fast", "smear"],
		animated: false,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 sum = vec4(0.0);
	float len = 0.05 * u_amount;
	for (int i = 0; i < 20; i++) {
		float t = float(i) / 19.0 - 0.5;
		sum += tex(uv + vec2(t * len, 0.0));
	}
	return sum / 20.0;
}`,
	},
	{
		id: "earthquake",
		name: "Earthquake",
		group: "motion",
		keywords: ["earthquake", "shake", "strong", "impact", "boom", "vibrate"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = u_amount;
	float f = floor(u_time * 30.0);
	vec2 off = (vec2(hash(vec2(f, 1.0)), hash(vec2(f, 2.0))) - 0.5) * 0.09 * a;
	float rot = (hash(vec2(f, 3.0)) - 0.5) * 0.06 * a;
	vec2 p = (uv - 0.5) / (1.0 + 0.12 * a);
	p = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * p;
	vec2 q = p + 0.5 + off;
	vec4 c = tex(q);
	c.r = tex(q + vec2(0.006 * a, 0.0)).r;
	return c;
}`,
	},
	{
		id: "spin-loop",
		name: "Rotate",
		group: "motion",
		keywords: ["rotate", "spin", "turn", "dizzy"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 asp = aspect();
	vec2 p = (uv - 0.5) * asp;
	float ang = u_time * 1.5 * u_amount;
	p = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p;
	p /= 1.0 + 0.8 * u_amount;
	return tex(p / asp + 0.5);
}`,
	},
	// ----------------------------------------------------------------- frame
	{
		id: "rec-frame",
		name: "Camera REC",
		group: "frame",
		keywords: ["rec", "camera", "camcorder", "record", "viewfinder", "vlog"],
		animated: true,
		defaultAmount: 1,
		glsl: /* glsl */ `
float box(vec2 p, vec2 a, vec2 b) {
	return step(a.x, p.x) * step(p.x, b.x) * step(a.y, p.y) * step(p.y, b.y);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 px = uv * u_res;
	float s = u_res.y / 1080.0;
	float m = 60.0 * s;
	float L = 90.0 * s;
	float t = 6.0 * s;
	float mark = 0.0;
	// Corner brackets.
	vec2 q = vec2(min(px.x, u_res.x - px.x), min(px.y, u_res.y - px.y));
	mark += box(q, vec2(m, m), vec2(m + L, m + t));
	mark += box(q, vec2(m, m), vec2(m + t, m + L));
	// Centre cross.
	vec2 cc = abs(px - u_res * 0.5);
	mark += box(cc, vec2(0.0), vec2(28.0 * s, 2.0 * s)) + box(cc, vec2(0.0), vec2(2.0 * s, 28.0 * s));
	c.rgb = mix(c.rgb, vec3(1.0), clamp(mark, 0.0, 1.0) * u_amount);
	// Blinking red dot (top left).
	vec2 dot = vec2(m + 40.0 * s, u_res.y - m - 40.0 * s);
	float blink = step(0.5, fract(u_time));
	float d = smoothstep(17.0 * s, 15.0 * s, length(px - dot));
	c.rgb = mix(c.rgb, vec3(1.0, 0.1, 0.1), d * blink * u_amount);
	return c;
}`,
	},
	{
		id: "cinema-bars",
		name: "Cinema bars",
		group: "frame",
		keywords: ["cinema", "letterbox", "bars", "movie", "widescreen", "film"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float target = 2.39;
	float frameRatio = u_res.x / u_res.y;
	float bar = max(0.0, (1.0 - frameRatio / target) * 0.5) * u_amount;
	bar = max(bar, 0.1 * u_amount);
	float inBar = step(uv.y, bar) + step(1.0 - bar, uv.y);
	return vec4(mix(c.rgb, vec3(0.0), clamp(inBar, 0.0, 1.0)), max(c.a, inBar));
}`,
	},
	{
		id: "split-2",
		name: "Split screen 2",
		group: "frame",
		keywords: ["split", "screen", "duplicate", "two", "copy"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 q = vec2(uv.x, fract(uv.y * 2.0));
	q.y = 0.25 + q.y * 0.5;
	vec4 split = tex(q);
	return mix(tex(uv), split, u_amount);
}`,
	},
	{
		id: "split-4",
		name: "Split screen 4",
		group: "frame",
		keywords: ["split", "grid", "four", "2x2", "screen"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 q = fract(uv * 2.0);
	vec2 px = 1.0 / u_res;
	vec2 cell = fract(uv * 2.0);
	float gap = step(cell.x, px.x * 6.0) + step(1.0 - px.x * 6.0, cell.x) + step(cell.y, px.y * 6.0) + step(1.0 - px.y * 6.0, cell.y);
	vec4 c = tex(q);
	c.rgb = mix(c.rgb, vec3(1.0), clamp(gap, 0.0, 1.0));
	return mix(tex(uv), c, u_amount);
}`,
	},
	{
		id: "mirror-tiles",
		name: "Mirror tiles",
		group: "frame",
		keywords: ["tiles", "mirror", "pattern", "repeat", "kaleido"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 g = uv * 3.0;
	vec2 f = fract(g);
	vec2 i = floor(g);
	if (mod(i.x, 2.0) > 0.5) f.x = 1.0 - f.x;
	if (mod(i.y, 2.0) > 0.5) f.y = 1.0 - f.y;
	return mix(tex(uv), tex(f), u_amount);
}`,
	},
	{
		id: "chroma-key",
		name: "Chroma key",
		group: "key",
		keywords: ["green screen", "chroma", "key", "remove background", "blue screen"],
		animated: false,
		defaultAmount: 0.55,
		glsl: /* glsl */ `
vec3 toYcc(vec3 c) {
	float y = dot(c, vec3(0.299, 0.587, 0.114));
	return vec3(y, (c.b - y) * 0.565, (c.r - y) * 0.713);
}
vec3 fromYcc(vec3 v) {
	float r = v.x + v.z / 0.713;
	float b = v.x + v.y / 0.565;
	float g = (v.x - 0.299 * r - 0.114 * b) / 0.587;
	return vec3(r, g, b);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 ycc = toYcc(c.rgb);
	vec2 key = toYcc(u_color).yz;
	float d = distance(ycc.yz, key);
	// u_amount: how far from the key colour still counts as background.
	float similarity = mix(0.015, 0.32, u_amount);
	float softness = 0.002 + u_soft * 0.2;
	float alpha = smoothstep(similarity, similarity + softness, d);
	// Remove the key colour that bleeds onto edges (hair, outlines).
	vec2 dir = length(key) > 1e-4 ? normalize(key) : vec2(0.0);
	float along = max(0.0, dot(ycc.yz, dir));
	vec2 chroma = ycc.yz - dir * along * u_spill * (1.0 - alpha * 0.5);
	vec3 rgb = clamp(fromYcc(vec3(ycc.x, chroma)), 0.0, 1.0);
	return vec4(rgb, c.a * alpha);
}`,
	},
];

// The chroma key stays last so it remains the final entry, as before.
export const FX_DEFINITIONS: FxDefinition[] = [
	...OVERLAY_FX,
	...SKIN_FX,
	...[...BASE_FX.filter((d) => d.group !== "key"), ...MORE_FX, ...LIBRARY_FX, ...EXTRA_FX].map((d) =>
		OVERLAY_MEMBERS.includes(d.id) ? { ...d, group: "overlay" as const } : d,
	),
	...BASE_FX.filter((d) => d.group === "key"),
];

/** The same picture under another name; kept so that saved projects find them. */
const REPEATS = new Set([
	"mirror", // x-mirror-left
	"mirror-vertical", // x-mirror-top
	"split-2", // x-split-2v
]);

/** The effects the panel offers. The "key" ones live in the inspector. */
export const FX_LIBRARY: FxDefinition[] = FX_DEFINITIONS.filter((d) => d.group !== "key" && !REPEATS.has(d.id));

const byId = new Map(FX_DEFINITIONS.map((d) => [d.id, d]));

export function getFxDefinition(id: string): FxDefinition | null {
	return byId.get(id) ?? null;
}
