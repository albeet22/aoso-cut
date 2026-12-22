// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** More clip effects (original shaders); same format as ./definitions.ts. */
import type { FxDefinition } from "./definitions";

export const MORE_FX: FxDefinition[] = [
	{
		id: "posterize",
		name: "Posterize",
		group: "stylize",
		keywords: ["posterize", "poster", "flat", "pop art", "levels"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float levels = mix(12.0, 3.0, u_amount);
	vec3 p = floor(c.rgb * levels + 0.5) / levels;
	return vec4(p, c.a);
}`,
	},
	{
		id: "emboss",
		name: "Emboss",
		group: "stylize",
		keywords: ["emboss", "relief", "metal", "stone", "carved"],
		animated: false,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 px = 1.5 / u_res * (u_res.x / 1920.0);
	float a = luma(tex(uv - px).rgb);
	float b = luma(tex(uv + px).rgb);
	float relief = clamp(0.5 + (b - a) * 3.0, 0.0, 1.0);
	vec3 metal = vec3(relief) * vec3(1.0, 0.98, 0.94);
	return vec4(mix(c.rgb, metal, u_amount), c.a);
}`,
	},
	{
		id: "oil-paint",
		name: "Oil paint",
		group: "stylize",
		keywords: ["oil", "paint", "painting", "art", "brush", "kuwahara"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 px = 1.0 / u_res * (min(u_res.x, u_res.y) / 1080.0) * mix(1.5, 4.8, u_amount);
	vec3 best = c.rgb;
	float bestVar = 1e9;
	for (int q = 0; q < 4; q++) {
		vec2 dir = vec2(q == 0 || q == 3 ? -1.0 : 1.0, q < 2 ? -1.0 : 1.0);
		vec3 sum = vec3(0.0);
		vec3 sum2 = vec3(0.0);
		for (int i = 0; i <= 3; i++) {
			for (int j = 0; j <= 3; j++) {
				vec3 s = tex(uv + vec2(float(i), float(j)) * dir * px).rgb;
				sum += s;
				sum2 += s * s;
			}
		}
		vec3 mean = sum / 16.0;
		vec3 v = abs(sum2 / 16.0 - mean * mean);
		float variance = v.r + v.g + v.b;
		if (variance < bestVar) {
			bestVar = variance;
			best = mean;
		}
	}
	best = mix(vec3(luma(best)), best, 1.0 + 0.3 * u_amount);
	return vec4(mix(c.rgb, best, clamp(u_amount * 2.0, 0.0, 1.0)), c.a);
}`,
	},
	{
		id: "crosshatch",
		name: "Crosshatch",
		group: "stylize",
		keywords: ["crosshatch", "pencil", "drawing", "ink", "hatch", "sketch"],
		animated: false,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = luma(c.rgb);
	vec2 p = uv * u_res / (u_res.x / 1920.0);
	float ink = 1.0;
	if (l < 0.8 && mod(p.x + p.y, 10.0) < 1.6) ink = 0.0;
	if (l < 0.6 && mod(p.x - p.y, 10.0) < 1.6) ink = 0.0;
	if (l < 0.4 && mod(p.x + p.y - 5.0, 10.0) < 1.6) ink = 0.0;
	if (l < 0.2 && mod(p.x - p.y - 5.0, 10.0) < 1.6) ink = 0.0;
	vec3 paper = vec3(0.97, 0.95, 0.9) * ink + vec3(0.1, 0.1, 0.15) * (1.0 - ink);
	return vec4(mix(c.rgb, paper, u_amount), c.a);
}`,
	},
	{
		id: "dreamy",
		name: "Dreamy",
		group: "light",
		keywords: ["dreamy", "soft", "dream", "pastel", "romantic", "haze"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 px = 1.0 / u_res * (u_res.x / 1920.0) * 6.0;
	vec3 blur = vec3(0.0);
	for (int i = 0; i < 12; i++) {
		float a = float(i) / 12.0 * 2.0 * PI;
		blur += tex(uv + vec2(cos(a), sin(a)) * px).rgb;
		blur += tex(uv + vec2(cos(a), sin(a)) * px * 2.2).rgb;
	}
	blur /= 24.0;
	vec3 soft = 1.0 - (1.0 - c.rgb) * (1.0 - blur * 0.6);
	soft = mix(soft, soft * vec3(1.03, 0.98, 1.05) + 0.04, 0.6);
	return vec4(mix(c.rgb, clamp(soft, 0.0, 1.0), u_amount), c.a);
}`,
	},
	{
		id: "fog",
		name: "Fog",
		group: "light",
		keywords: ["fog", "mist", "smoke", "haze", "cloud", "horror"],
		animated: true,
		defaultAmount: 0.55,
		glsl: /* glsl */ `
float fbm(vec2 p) {
	float v = 0.0;
	float amp = 0.5;
	for (int i = 0; i < 5; i++) {
		v += noise(p) * amp;
		p *= 2.03;
		amp *= 0.5;
	}
	return v;
}
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p = uv * aspect() * 3.0;
	float f = fbm(p + vec2(u_time * 0.08, u_time * 0.02));
	f = fbm(p + f * 1.5 + vec2(-u_time * 0.05, 0.0));
	float density = smoothstep(0.25, 0.85, f) * (1.1 - uv.y * 0.5) * u_amount;
	return vec4(mix(c.rgb, vec3(0.86, 0.88, 0.9), clamp(density, 0.0, 0.85)), c.a);
}`,
	},
	{
		id: "lens-flare",
		name: "Lens flare",
		group: "light",
		keywords: ["lens", "flare", "sun", "anamorphic", "cinematic", "light"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 asp = aspect();
	vec2 sun = vec2(0.22 + 0.04 * sin(u_time * 0.4), 0.8);
	vec2 d = (uv - sun) * asp;
	float core = exp(-dot(d, d) * 90.0);
	float streak = exp(-abs(d.y) * 120.0) * exp(-abs(d.x) * 2.5);
	vec3 light = vec3(1.0, 0.85, 0.6) * core * 1.5 + vec3(0.6, 0.75, 1.0) * streak * 0.8;
	// Ghosts along the line through the centre.
	vec2 axis = vec2(0.5) - sun;
	for (int i = 1; i <= 4; i++) {
		vec2 g = sun + axis * (float(i) * 0.45);
		vec2 dg = (uv - g) * asp;
		float r = 0.02 + float(i) * 0.012;
		float ring = smoothstep(r, r * 0.6, length(dg));
		light += hueShift(vec3(0.5, 0.35, 0.2), float(i) * 1.3) * ring * 0.35;
	}
	return vec4(c.rgb + light * u_amount, c.a);
}`,
	},
	{
		id: "prism",
		name: "Prism",
		group: "glitch",
		keywords: ["prism", "rainbow", "dispersion", "chromatic", "crystal"],
		animated: false,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 dir = uv - 0.5;
	float s = 0.025 * u_amount;
	vec4 c = tex(uv);
	vec3 acc = vec3(0.0);
	vec3 weight = vec3(0.0);
	for (int i = 0; i < 7; i++) {
		float t = float(i) / 6.0;
		vec3 w = clamp(abs(fract(t + vec3(0.0, 0.333, 0.667)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
		acc += tex(uv - dir * s * (t - 0.5) * 2.0).rgb * w;
		weight += w;
	}
	return vec4(acc / weight, c.a);
}`,
	},
	{
		id: "heat-haze",
		name: "Heat haze",
		group: "distort",
		keywords: ["heat", "haze", "mirage", "desert", "hot", "shimmer"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 p = uv * aspect() * 8.0;
	float n1 = noise(p + vec2(0.0, -u_time * 2.0));
	float n2 = noise(p * 1.7 + vec2(3.1, -u_time * 2.6));
	vec2 offset = (vec2(n1, n2) - 0.5) * 0.012 * u_amount * (1.2 - uv.y);
	return tex(uv + offset);
}`,
	},
	{
		id: "glitter",
		name: "Glitter",
		group: "party",
		keywords: ["glitter", "sparkle", "shine", "diamond", "bling", "stars"],
		animated: true,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	// Small four-point glints in two sizes, more of them where the picture is light.
	float s = min(u_res.x, u_res.y) / 1080.0;
	float bright = smoothstep(0.1, 0.7, luma(c.rgb));
	vec3 add = vec3(0.0);
	for (int l = 0; l < 2; l++) {
		float fl = float(l);
		vec2 p = uv * u_res / (s * (22.0 + fl * 26.0)) + fl * 7.3;
		vec2 cell = floor(p);
		float h = hash(cell + fl * 19.0);
		vec2 q = fract(p) - 0.5;
		float twinkle = pow(max(0.0, sin(u_time * (2.0 + fract(h * 41.0) * 4.0) + h * 80.0)), 8.0);
		float glint = max(0.0, 1.0 - length(q) * 2.1) * clamp(0.006 / (abs(q.x * q.y) + 0.004), 0.0, 1.0);
		vec3 tint = mix(vec3(1.0), hueShift(vec3(1.0, 0.7, 0.4), h * 60.0), 0.35);
		add += tint * glint * twinkle * step(mix(0.93, 0.62, bright), h);
	}
	return vec4(c.rgb + add * 1.7 * u_amount, c.a);
}`,
	},
	{
		id: "strobe",
		name: "Strobe",
		group: "party",
		keywords: ["strobe", "flash", "club", "party", "blink", "beat"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float beat = fract(u_time * 4.0);
	float flash = exp(-beat * 10.0);
	vec3 lit = mix(c.rgb, vec3(1.0), flash * 0.75);
	lit = mix(lit, lit * 0.45, (1.0 - flash) * 0.5);
	return vec4(mix(c.rgb, lit, u_amount), c.a);
}`,
	},
];
