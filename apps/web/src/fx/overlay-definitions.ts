// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Overlays: light and particles laid over the picture (film burns, embers,
 * petals, bubbles, smoke…). Original shaders in the ./definitions.ts format;
 * here uv.y = 0 is the bottom of the frame, so
 * the shaders flip it to make "down" mean down.
 */
import type { FxDefinition } from "./definitions";

const screen = /* glsl */ `
vec3 screenBlend(vec3 base, vec3 light) { return 1.0 - (1.0 - base) * (1.0 - clamp(light, 0.0, 1.0)); }
`;

export const OVERLAY_FX: FxDefinition[] = [
	{
		id: "film-burn",
		name: "Film burn",
		group: "overlay",
		keywords: ["film burn", "burn", "fire", "transition", "flare", "orange", "حرق"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `${screen}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	float t = u_time;
	float n = noise(p * 2.5 + vec2(t * 0.6, -t * 0.4)) * 0.6 + noise(p * 6.0 - t * 0.9) * 0.4;
	vec2 centre = vec2(0.1 + 0.8 * fract(t * 0.08), 0.35 + 0.3 * sin(t * 0.35)) * aspect();
	float d = length(p - centre);
	float burn = smoothstep(0.95, 0.0, d + (n - 0.5) * 0.7) * (0.75 + 0.25 * sin(t * 1.7));
	vec3 col = mix(vec3(0.85, 0.12, 0.02), vec3(1.0, 0.86, 0.45), smoothstep(0.45, 1.0, burn));
	c.rgb = mix(c.rgb, screenBlend(c.rgb, col * burn * 1.5), u_amount);
	return c;
}`,
	},
	{
		id: "embers",
		name: "Embers",
		group: "overlay",
		keywords: ["embers", "sparks", "fire", "glow", "particles", "جمر"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `${screen}
float emberLayer(vec2 p, float scale, float speed, float t) {
	p *= scale;
	p.y += t * speed;
	p.x += sin(p.y * 1.3 + t * 0.7) * 0.25;
	vec2 cell = floor(p);
	vec2 f = fract(p) - 0.5;
	float h = hash(cell);
	vec2 off = vec2(hash(cell + 1.7), hash(cell + 9.2)) - 0.5;
	float flick = 0.6 + 0.4 * sin(t * 8.0 + h * 40.0);
	float r = 0.03 + 0.05 * hash(cell + 4.4);
	return step(0.7, h) * smoothstep(r * 2.5, 0.0, length(f - off * 0.7)) * flick;
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	float e = emberLayer(p, 7.0, 0.8, u_time) + emberLayer(p, 12.0, 1.3, u_time) * 0.8 + emberLayer(p, 20.0, 1.9, u_time) * 0.6;
	float low = smoothstep(0.0, 1.0, 1.0 - uv.y);
	vec3 col = mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.8, 0.35), clamp(e, 0.0, 1.0)) * e * (0.45 + 0.9 * low);
	col += vec3(0.3, 0.07, 0.0) * pow(1.0 - uv.y, 3.0) * 0.6;
	c.rgb = mix(c.rgb, screenBlend(c.rgb, col), u_amount);
	return c;
}`,
	},
	{
		id: "fireflies",
		name: "Fireflies",
		group: "overlay",
		keywords: ["fireflies", "glow", "magic", "night", "lights", "يراعات"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `${screen}
float flyLayer(vec2 p, float scale, float t) {
	p *= scale;
	vec2 cell = floor(p);
	float h = hash(cell);
	vec2 centre = vec2(0.5) + 0.33 * vec2(sin(t * (0.3 + h) + h * 20.0), cos(t * (0.4 + h * 0.5) + h * 11.0));
	float d = length(fract(p) - centre);
	float blink = smoothstep(0.15, 1.0, sin(t * (1.0 + h * 2.0) + h * 30.0) * 0.5 + 0.5);
	return step(0.5, h) * blink * (smoothstep(0.07, 0.0, d) + 0.35 * smoothstep(0.3, 0.0, d));
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	float g = flyLayer(p, 5.0, u_time) + flyLayer(p + 3.3, 8.0, u_time * 1.2) * 0.7;
	c.rgb = mix(c.rgb, screenBlend(c.rgb, vec3(0.85, 1.0, 0.4) * g), u_amount);
	return c;
}`,
	},
	{
		id: "petals",
		name: "Falling petals",
		group: "overlay",
		keywords: ["petals", "sakura", "flowers", "wedding", "spring", "romantic", "pink", "بتلات", "ورد"],
		animated: true,
		defaultAmount: 0.85,
		glsl: /* glsl */ `
float petalLayer(vec2 p, float scale, float speed, float t) {
	p *= scale;
	p.y -= t * speed;
	p.x += sin(p.y * 0.8 + t * 0.9) * 0.6 - t * speed * 0.3;
	vec2 cell = floor(p);
	vec2 f = fract(p) - 0.5;
	float h = hash(cell);
	f -= (vec2(hash(cell + 2.3), hash(cell + 5.1)) - 0.5) * 0.5;
	float a = t * (1.0 + h * 2.0) + h * 6.28;
	f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f;
	f.x *= 1.0 + 0.8 * abs(sin(a * 0.7));
	float size = 0.1 + 0.07 * hash(cell + 8.8);
	float d = length(f / vec2(size, size * 0.6));
	return step(0.6, h) * smoothstep(1.0, 0.75, d) * (0.85 + 0.15 * f.y / size);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	float m = petalLayer(p, 2.8, 0.4, u_time) + petalLayer(p + 1.7, 4.8, 0.65, u_time) * 0.85 + petalLayer(p + 4.1, 8.0, 0.9, u_time) * 0.6;
	vec3 col = mix(vec3(1.0, 0.66, 0.78), vec3(1.0, 0.88, 0.93), clamp(m - 0.5, 0.0, 1.0));
	c.rgb = mix(c.rgb, col, clamp(m, 0.0, 1.0) * u_amount);
	return c;
}`,
	},
	{
		id: "autumn-leaves",
		name: "Autumn leaves",
		group: "overlay",
		keywords: ["leaves", "autumn", "fall", "orange", "nature", "أوراق", "خريف"],
		animated: true,
		defaultAmount: 0.85,
		glsl: /* glsl */ `
vec4 leafLayer(vec2 p, float scale, float speed, float t) {
	p *= scale;
	p.y -= t * speed;
	p.x += sin(p.y * 0.6 + t * 0.7) * 0.8;
	vec2 cell = floor(p);
	vec2 f = fract(p) - 0.5;
	float h = hash(cell);
	f -= (vec2(hash(cell + 3.7), hash(cell + 6.2)) - 0.5) * 0.45;
	float a = t * (0.8 + h * 1.8) + h * 6.28;
	f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f;
	float size = 0.13 + 0.07 * hash(cell + 1.9);
	vec2 q = f / vec2(size * 0.55, size);
	float leaf = 1.0 - (q.x * q.x + pow(abs(q.y), 1.4));
	float vein = smoothstep(0.06, 0.0, abs(q.x)) * 0.25;
	float mask = step(0.62, h) * smoothstep(0.0, 0.12, leaf);
	float k = hash(cell + 11.0);
	vec3 col = k < 0.33 ? vec3(0.85, 0.32, 0.07) : (k < 0.66 ? vec3(0.95, 0.62, 0.12) : vec3(0.7, 0.16, 0.08));
	return vec4(col * (1.0 - vein), mask);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	vec4 a = leafLayer(p, 2.4, 0.35, u_time);
	vec4 b = leafLayer(p + 2.9, 4.2, 0.55, u_time);
	c.rgb = mix(c.rgb, b.rgb, b.a * 0.85 * u_amount);
	c.rgb = mix(c.rgb, a.rgb, a.a * u_amount);
	return c;
}`,
	},
	{
		id: "bubbles",
		name: "Bubbles",
		group: "overlay",
		keywords: ["bubbles", "soap", "underwater", "kids", "float", "فقاعات"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
float bubbleLayer(vec2 p, float scale, float speed, float t) {
	p *= scale;
	p.y += t * speed;
	p.x += sin(p.y * 0.9 + t) * 0.2;
	vec2 cell = floor(p);
	vec2 f = fract(p) - 0.5;
	float h = hash(cell);
	f -= (vec2(hash(cell + 1.1), hash(cell + 2.2)) - 0.5) * 0.4;
	float r = 0.14 + 0.16 * hash(cell + 3.3);
	float d = length(f);
	float body = smoothstep(r, r * 0.93, d);
	float inner = smoothstep(r * 0.9, r * 0.45, d);
	float shine = smoothstep(r * 0.28, 0.0, length(f + vec2(r * 0.38, r * 0.38)));
	return step(0.66, h) * ((body - inner * 0.85) * 0.75 + shine * 0.9 + body * 0.06);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	float b = bubbleLayer(p, 3.0, 0.35, u_time) + bubbleLayer(p + 5.0, 5.5, 0.55, u_time) * 0.8;
	vec3 tint = vec3(0.85, 0.95, 1.0) + 0.15 * vec3(sin(uv.x * 9.0 + u_time), sin(uv.y * 7.0), cos(uv.x * 5.0));
	c.rgb = mix(c.rgb, clamp(c.rgb + tint * b, 0.0, 1.0), u_amount);
	return c;
}`,
	},
	{
		id: "twinkle",
		name: "Twinkling stars",
		group: "overlay",
		keywords: ["stars", "twinkle", "sparkle", "magic", "glitter", "night", "نجوم"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `${screen}
float starLayer(vec2 p, float scale, float t) {
	p *= scale;
	vec2 cell = floor(p);
	float h = hash(cell);
	vec2 f = fract(p) - 0.5 - (vec2(hash(cell + 4.0), hash(cell + 8.0)) - 0.5) * 0.6;
	float blink = pow(max(0.0, sin(t * (1.5 + h * 2.5) + h * 50.0)), 6.0);
	float rays = max(0.0, 1.0 - abs(f.x) * 30.0) * max(0.0, 1.0 - abs(f.y) * 2.5)
		+ max(0.0, 1.0 - abs(f.y) * 30.0) * max(0.0, 1.0 - abs(f.x) * 2.5);
	float core = smoothstep(0.07, 0.0, length(f));
	return step(0.72, h) * blink * (rays * 0.9 + core);
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	float s = starLayer(p, 6.0, u_time) + starLayer(p + 7.7, 10.0, u_time * 1.3) * 0.7;
	c.rgb = mix(c.rgb, screenBlend(c.rgb, vec3(1.0, 0.93, 0.7) * s), u_amount);
	return c;
}`,
	},
	{
		id: "smoke",
		name: "Smoke",
		group: "overlay",
		keywords: ["smoke", "mist", "haze", "steam", "dramatic", "دخان"],
		animated: true,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
float smokeFbm(vec2 p) {
	float v = 0.0;
	float a = 0.5;
	for (int i = 0; i < 5; i++) {
		v += a * noise(p);
		p = p * 2.03 + vec2(1.7, 9.2);
		a *= 0.5;
	}
	return v;
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect() * 2.5;
	float t = u_time;
	vec2 q = vec2(smokeFbm(p + vec2(0.0, t * 0.25)), smokeFbm(p + vec2(5.2, 1.3) + t * 0.15));
	float s = smokeFbm(p + 2.0 * q + vec2(0.0, t * 0.35));
	float density = smoothstep(0.35, 0.85, s) * (0.35 + 0.65 * smoothstep(0.0, 1.0, 1.0 - uv.y));
	c.rgb = mix(c.rgb, vec3(0.86, 0.87, 0.9), density * u_amount * 0.9);
	return c;
}`,
	},
	{
		id: "light-sweep",
		name: "Light sweep",
		group: "overlay",
		keywords: ["shine", "sweep", "glint", "reflection", "logo", "product", "لمعة"],
		animated: true,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float pos = mix(-0.4, 1.4, fract(u_time / 2.5));
	float x = (uv.x * aspect().x + uv.y * 0.6) / (aspect().x + 0.6);
	float band = smoothstep(0.09, 0.0, abs(x - pos)) + 0.5 * smoothstep(0.025, 0.0, abs(x - pos - 0.06));
	c.rgb = clamp(c.rgb + vec3(1.0, 0.97, 0.9) * band * 0.65 * u_amount, 0.0, 1.0);
	return c;
}`,
	},
	{
		id: "rainbow-leak",
		name: "Rainbow leak",
		group: "overlay",
		keywords: ["rainbow", "light leak", "prism", "colourful", "dreamy", "قوس"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `${screen}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float t = u_time * 0.3;
	vec2 p1 = vec2(0.05 + 0.15 * sin(t), 0.2 + 0.2 * cos(t * 1.2));
	vec2 p2 = vec2(0.95 + 0.1 * cos(t * 0.9), 0.8 + 0.15 * sin(t * 1.4));
	vec3 a = hueShift(vec3(1.0, 0.3, 0.1), t * 1.5) * smoothstep(0.8, 0.0, length((uv - p1) * vec2(1.0, 1.3)));
	vec3 b = hueShift(vec3(0.2, 0.4, 1.0), t * 1.1) * smoothstep(0.7, 0.0, length((uv - p2) * vec2(1.2, 1.0)));
	c.rgb = mix(c.rgb, screenBlend(c.rgb, a + b), u_amount);
	return c;
}`,
	},
	{
		id: "paper",
		name: "Paper texture",
		group: "overlay",
		keywords: ["paper", "texture", "vintage", "old", "print", "ورق"],
		animated: false,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = vec2(uv.x, 1.0 - uv.y) * aspect();
	float fibre = noise(p * vec2(420.0, 60.0)) * 0.5 + noise(p * vec2(60.0, 420.0)) * 0.5;
	float grain = noise(p * 900.0);
	float blot = noise(p * 3.0);
	vec3 paper = vec3(0.97, 0.94, 0.86) * (0.84 + 0.12 * fibre + 0.08 * grain) * (0.92 + 0.08 * blot) + 0.04;
	vec3 printed = c.rgb * paper;
	printed = mix(printed, vec3(luma(printed)) * vec3(1.0, 0.96, 0.88), 0.25);
	c.rgb = mix(c.rgb, printed, u_amount);
	return c;
}`,
	},
];

/** Existing effects that also belong with the overlays. */
export const OVERLAY_MEMBERS = ["light-leak", "film-grain", "dust", "snow", "rain", "bokeh", "fog", "lens-flare", "sparkles", "confetti", "hearts"];
