// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** The larger effects library (original shaders); same format as ./definitions.ts. */
import type { FxDefinition } from "./definitions";

type Def = Omit<FxDefinition, "glsl"> & { glsl: string };
const fx = (def: Def): FxDefinition => def;

export const LIBRARY_FX: FxDefinition[] = [
	// ------------------------------------------------------------ retro
	fx({
		id: "gameboy",
		name: "Handheld green",
		group: "retro",
		keywords: ["gameboy", "green", "4 colour", "retro", "pixel", "8-bit"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float cell = max(1.0, 4.0 * u_res.x / 1280.0);
	vec2 g = (floor(uv * u_res / cell) + 0.5) * cell / u_res;
	vec4 c = tex(g);
	float l = luma(c.rgb);
	vec3 pal = l < 0.25 ? vec3(0.06, 0.22, 0.06) : l < 0.5 ? vec3(0.19, 0.38, 0.19) : l < 0.75 ? vec3(0.55, 0.67, 0.06) : vec3(0.61, 0.74, 0.06);
	return vec4(mix(tex(uv).rgb, pal, u_amount), c.a);
}`,
	}),
	fx({
		id: "dither",
		name: "Dither",
		group: "retro",
		keywords: ["dither", "1-bit", "bayer", "retro", "mac"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
float bayer4(vec2 p) {
	ivec2 i = ivec2(mod(p, 4.0));
	int idx = i.x + i.y * 4;
	float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
	return (m[idx] + 0.5) / 16.0;
}
vec4 fx(vec2 uv) {
	float cell = max(1.0, 2.0 * u_res.x / 1280.0);
	vec2 p = floor(uv * u_res / cell);
	vec4 c = tex((p + 0.5) * cell / u_res);
	float v = luma(c.rgb) > bayer4(p) ? 1.0 : 0.0;
	return vec4(mix(tex(uv).rgb, vec3(v), u_amount), c.a);
}`,
	}),
	fx({
		id: "lcd",
		name: "LCD screen",
		group: "retro",
		keywords: ["lcd", "screen", "subpixel", "monitor", "tv"],
		animated: false,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float cell = max(3.0, 6.0 * u_res.x / 1920.0);
	vec2 p = uv * u_res / cell;
	vec4 c = tex((floor(p) + 0.5) * cell / u_res);
	float sub = fract(p.x) * 3.0;
	vec3 mask = vec3(step(sub, 1.0), step(1.0, sub) * step(sub, 2.0), step(2.0, sub));
	float rowGap = smoothstep(0.0, 0.12, fract(p.y)) * smoothstep(1.0, 0.88, fract(p.y));
	vec3 lcd = c.rgb * mask * 2.4 * rowGap;
	return vec4(mix(tex(uv).rgb, lcd, u_amount), c.a);
}`,
	}),
	fx({
		id: "eight-mm",
		name: "8mm home movie",
		group: "retro",
		keywords: ["8mm", "super 8", "home movie", "vintage", "film"],
		animated: true,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float t = floor(u_time * 18.0);
	vec2 weave = vec2(hash(vec2(t, 1.0)) - 0.5, hash(vec2(t, 2.0)) - 0.5) * 0.004 * u_amount;
	vec4 c = tex(uv + weave);
	vec3 warm = vec3(luma(c.rgb)) * vec3(1.1, 0.95, 0.75);
	vec3 col = mix(c.rgb, mix(c.rgb, warm, 0.55), u_amount);
	float grain = (hash(uv * u_res + t) - 0.5) * 0.12 * u_amount;
	float flicker = 1.0 + (hash(vec2(t, 7.0)) - 0.5) * 0.08 * u_amount;
	vec2 q = uv - 0.5;
	float vig = 1.0 - dot(q, q) * 1.6 * u_amount;
	return vec4((col + grain) * flicker * vig, c.a);
}`,
	}),
	fx({
		id: "newsprint",
		name: "Newsprint",
		group: "retro",
		keywords: ["newspaper", "print", "dots", "halftone", "comic"],
		animated: false,
		defaultAmount: 0.9,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float s = 8.0 * u_res.x / 1920.0;
	mat2 r = mat2(0.707, -0.707, 0.707, 0.707);
	vec2 p = r * (uv * u_res) / s;
	float d = length(fract(p) - 0.5);
	float ink = 1.0 - luma(c.rgb);
	float dot1 = 1.0 - smoothstep(sqrt(ink) * 0.55, sqrt(ink) * 0.55 + 0.08, d);
	vec3 paper = vec3(0.96, 0.94, 0.88);
	vec3 printed = mix(paper, vec3(0.08), dot1);
	return vec4(mix(c.rgb, printed, u_amount), c.a);
}`,
	}),
	// ------------------------------------------------------------ glitch
	fx({
		id: "block-glitch",
		name: "Block glitch",
		group: "glitch",
		keywords: ["glitch", "blocks", "digital", "corrupt", "error"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float t = floor(u_time * 12.0);
	vec2 block = floor(uv * vec2(12.0, 20.0));
	float r = hash(block + t);
	vec2 offset = vec2(0.0);
	if (r < 0.12 * u_amount) offset.x = (hash(block * 3.1 + t) - 0.5) * 0.2;
	vec4 c = tex(uv + offset);
	if (r < 0.04 * u_amount) c.rgb = c.gbr;
	return c;
}`,
	}),
	fx({
		id: "scan-tear",
		name: "Signal tear",
		group: "glitch",
		keywords: ["tear", "signal", "vhs", "glitch", "interference"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float band = fract(u_time * 0.35);
	float d = abs(uv.y - band);
	float tear = smoothstep(0.06, 0.0, d) * u_amount;
	float jitter = (hash(vec2(floor(uv.y * 200.0), floor(u_time * 30.0))) - 0.5) * 0.05 * tear;
	vec4 c = tex(uv + vec2(jitter + tear * 0.03, 0.0));
	c.r = tex(uv + vec2(jitter + tear * 0.04, 0.0)).r;
	return vec4(c.rgb + tear * 0.15, c.a);
}`,
	}),
	fx({
		id: "rgb-wave",
		name: "RGB wave",
		group: "glitch",
		keywords: ["rgb", "chromatic", "wave", "aberration", "trippy"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float s = sin(uv.y * 18.0 + u_time * 4.0) * 0.012 * u_amount;
	float r = tex(uv + vec2(s, 0.0)).r;
	vec4 g = tex(uv);
	float b = tex(uv - vec2(s, 0.0)).b;
	return vec4(r, g.g, b, g.a);
}`,
	}),
	fx({
		id: "smear",
		name: "Pixel smear",
		group: "glitch",
		keywords: ["smear", "drag", "datamosh", "melt", "glitch"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float row = floor(uv.y * 90.0);
	float on = step(1.0 - 0.35 * u_amount, hash(vec2(row, floor(u_time * 6.0))));
	float x = mix(uv.x, floor(uv.x * 8.0) / 8.0, on);
	return tex(vec2(x, uv.y));
}`,
	}),
	// ------------------------------------------------------------ distort
	fx({
		id: "pinch",
		name: "Pinch",
		group: "distort",
		keywords: ["pinch", "squeeze", "warp", "funny"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 asp = aspect();
	vec2 p = (uv - 0.5) * asp;
	float r = length(p);
	float k = u_amount * 0.9;
	vec2 q = p * (1.0 + k * max(0.0, 0.6 - r) * 1.5);
	return tex(q / asp + 0.5);
}`,
	}),
	fx({
		id: "water",
		name: "Underwater",
		group: "distort",
		keywords: ["water", "underwater", "refraction", "pool", "caustics"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 o = vec2(sin(uv.y * 20.0 + u_time * 2.0), cos(uv.x * 18.0 + u_time * 1.7)) * 0.006 * u_amount;
	vec4 c = tex(uv + o);
	float caustic = pow(noise(uv * 9.0 + u_time * 0.6) * noise(uv * 13.0 - u_time * 0.4), 2.0);
	vec3 tint = mix(c.rgb, c.rgb * vec3(0.7, 0.95, 1.1) + caustic * 0.5, u_amount);
	return vec4(tint, c.a);
}`,
	}),
	fx({
		id: "frosted-glass",
		name: "Frosted glass",
		group: "distort",
		keywords: ["frosted", "glass", "blur", "privacy", "window"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 o = (vec2(hash(uv * u_res), hash(uv * u_res + 17.0)) - 0.5) * 0.03 * u_amount;
	return tex(uv + o);
}`,
	}),
	fx({
		id: "mirror-vertical",
		name: "Mirror top/bottom",
		group: "distort",
		keywords: ["mirror", "reflect", "vertical", "symmetry", "lake"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 m = vec2(uv.x, uv.y < 0.5 ? 1.0 - uv.y : uv.y);
	return mix(tex(uv), tex(m), u_amount);
}`,
	}),
	fx({
		id: "tunnel",
		name: "Tunnel",
		group: "distort",
		keywords: ["tunnel", "vortex", "trippy", "infinite"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 p = (uv - 0.5) * aspect();
	float r = length(p);
	float a = atan(p.y, p.x);
	vec2 t = vec2(a / 6.2832 + 0.5, fract(0.25 / max(r, 0.02) + u_time * 0.4));
	return mix(tex(uv), tex(t), u_amount);
}`,
	}),
	fx({
		id: "wave-vertical",
		name: "Flag wave",
		group: "distort",
		keywords: ["flag", "wave", "wind", "cloth"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float w = sin(uv.x * 10.0 - u_time * 4.0) * 0.02 * u_amount * uv.x;
	vec4 c = tex(uv + vec2(0.0, w));
	float shade = 1.0 + cos(uv.x * 10.0 - u_time * 4.0) * 0.12 * u_amount;
	return vec4(c.rgb * shade, c.a);
}`,
	}),
	// ------------------------------------------------------------ light
	fx({
		id: "spotlight",
		name: "Spotlight",
		group: "light",
		keywords: ["spotlight", "stage", "focus", "dark", "theatre"],
		animated: true,
		defaultAmount: 0.7,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 centre = vec2(0.5 + 0.18 * sin(u_time * 0.7), 0.5 + 0.1 * cos(u_time * 0.9));
	float d = length((uv - centre) * aspect());
	float light = smoothstep(0.45, 0.15, d);
	return vec4(c.rgb * mix(1.0, 0.15 + light * 1.1, u_amount), c.a);
}`,
	}),
	fx({
		id: "disco",
		name: "Disco lights",
		group: "party",
		keywords: ["disco", "party", "lights", "club", "dance"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 add = vec3(0.0);
	for (int i = 0; i < 4; i++) {
		float fi = float(i);
		vec2 centre = vec2(0.5 + 0.4 * sin(u_time * (0.6 + fi * 0.2) + fi), 0.5 + 0.35 * cos(u_time * (0.5 + fi * 0.3) + fi * 2.0));
		float d = length((uv - centre) * aspect());
		vec3 col = 0.5 + 0.5 * cos(6.2832 * (fi * 0.25 + vec3(0.0, 0.33, 0.67)));
		add += col * smoothstep(0.3, 0.0, d);
	}
	return vec4(c.rgb * (1.0 - 0.35 * u_amount) + add * 0.6 * u_amount, c.a);
}`,
	}),
	fx({
		id: "flicker",
		name: "Flicker",
		group: "light",
		keywords: ["flicker", "candle", "old", "horror", "lights"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float f = noise(vec2(u_time * 12.0, 0.0));
	return vec4(c.rgb * (1.0 - u_amount * 0.6 * f), c.a);
}`,
	}),
	fx({
		id: "glow-pulse",
		name: "Glow pulse",
		group: "light",
		keywords: ["glow", "pulse", "bloom", "beat", "dreamy"],
		animated: true,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 px = 6.0 / u_res;
	vec3 blur = (tex(uv + px).rgb + tex(uv - px).rgb + tex(uv + vec2(px.x, -px.y)).rgb + tex(uv + vec2(-px.x, px.y)).rgb) * 0.25;
	float pulse = 0.5 + 0.5 * sin(u_time * 5.0);
	vec3 bloom = max(blur - 0.55, 0.0) * 2.2 * pulse * u_amount;
	return vec4(c.rgb + bloom, c.a);
}`,
	}),
	fx({
		id: "color-vignette",
		name: "Pink vignette",
		group: "light",
		keywords: ["vignette", "pink", "romantic", "soft", "edges"],
		animated: false,
		defaultAmount: 0.6,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 q = (uv - 0.5) * aspect();
	float v = smoothstep(0.35, 0.95, length(q));
	return vec4(mix(c.rgb, vec3(1.0, 0.45, 0.7), v * u_amount * 0.8), c.a);
}`,
	}),
	// ------------------------------------------------------------ stylize
	fx({
		id: "cartoon",
		name: "Cartoon",
		group: "stylize",
		keywords: ["cartoon", "toon", "comic", "animation", "cel"],
		animated: false,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 flat1 = floor(c.rgb * 5.0 + 0.5) / 5.0;
	float edge = smoothstep(0.15, 0.4, sobel(uv));
	vec3 toon = mix(flat1 * 1.08, vec3(0.05), edge);
	return vec4(mix(c.rgb, toon, u_amount), c.a);
}`,
	}),
	fx({
		id: "watercolor",
		name: "Watercolour",
		group: "stylize",
		keywords: ["watercolor", "watercolour", "paint", "art", "soft"],
		animated: false,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 o = (vec2(noise(uv * 40.0), noise(uv * 40.0 + 9.0)) - 0.5) * 0.012;
	vec4 c = tex(uv + o);
	vec3 soft = floor(c.rgb * 7.0 + 0.5) / 7.0;
	float paper = 0.92 + 0.08 * noise(uv * 300.0);
	vec3 wash = mix(soft, vec3(1.0), 0.18) * paper;
	float edge = smoothstep(0.2, 0.6, sobel(uv)) * 0.35;
	return vec4(mix(c.rgb, wash - edge, u_amount), c.a);
}`,
	}),
	fx({
		id: "pop-quad",
		name: "Pop art ×4",
		group: "stylize",
		keywords: ["pop art", "warhol", "four", "grid", "colour"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 cell = floor(uv * 2.0);
	vec2 local = fract(uv * 2.0);
	float l = luma(tex(local).rgb);
	float k = cell.x + cell.y * 2.0;
	vec3 a = k < 0.5 ? vec3(1.0, 0.2, 0.55) : k < 1.5 ? vec3(0.2, 0.8, 1.0) : k < 2.5 ? vec3(1.0, 0.85, 0.1) : vec3(0.55, 0.3, 1.0);
	vec3 b = vec3(1.0) - a * 0.6;
	vec3 pop = l > 0.5 ? b : a * (0.4 + l);
	return vec4(mix(tex(uv).rgb, pop, u_amount), 1.0);
}`,
	}),
	fx({
		id: "hex-mosaic",
		name: "Hex mosaic",
		group: "stylize",
		keywords: ["hexagon", "mosaic", "tiles", "honeycomb"],
		animated: false,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float size = mix(0.008, 0.05, u_amount);
	vec2 p = uv * aspect() / size;
	vec2 r = vec2(1.0, 1.732);
	vec2 h = r * 0.5;
	vec2 a = mod(p, r) - h;
	vec2 b = mod(p - h, r) - h;
	vec2 g = dot(a, a) < dot(b, b) ? p - a : p - b;
	return tex(g * size / aspect());
}`,
	}),
	fx({
		id: "blueprint",
		name: "Blueprint",
		group: "stylize",
		keywords: ["blueprint", "plan", "lines", "technical", "architect"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float e = smoothstep(0.08, 0.35, sobel(uv));
	vec2 grid = abs(fract(uv * u_res / 40.0) - 0.5);
	float lines = step(0.47, max(grid.x, grid.y)) * 0.12;
	vec3 bp = vec3(0.07, 0.25, 0.55) + lines + e * vec3(0.85, 0.92, 1.0);
	return vec4(mix(c.rgb, bp, u_amount), c.a);
}`,
	}),
	fx({
		id: "infrared",
		name: "Infrared",
		group: "stylize",
		keywords: ["infrared", "ir", "surreal", "pink", "false colour"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float veg = clamp(c.g * 1.6 - c.r * 0.5, 0.0, 1.0);
	vec3 ir = vec3(0.95 * veg + c.r * 0.5, c.b * 0.6 + veg * 0.35, c.g * 0.8 + 0.1);
	return vec4(mix(c.rgb, ir, u_amount), c.a);
}`,
	}),
	fx({
		id: "gold-tone",
		name: "Gold",
		group: "stylize",
		keywords: ["gold", "golden", "metal", "luxury", "tone"],
		animated: false,
		defaultAmount: 0.8,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = luma(c.rgb);
	vec3 gold = mix(vec3(0.25, 0.15, 0.02), vec3(1.0, 0.86, 0.45), smoothstep(0.0, 1.0, l));
	return vec4(mix(c.rgb, gold, u_amount), c.a);
}`,
	}),
	fx({
		id: "pencil-colour",
		name: "Coloured pencil",
		group: "stylize",
		keywords: ["pencil", "drawing", "sketch", "colour", "crayon"],
		animated: false,
		defaultAmount: 0.85,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float e = smoothstep(0.05, 0.4, sobel(uv));
	float hatch = 0.85 + 0.15 * step(0.5, fract((uv.x + uv.y) * u_res.y / 6.0));
	vec3 paper = vec3(0.98, 0.97, 0.93);
	vec3 drawn = mix(paper, c.rgb * 1.1, 0.55) * hatch - e * 0.6;
	return vec4(mix(c.rgb, drawn, u_amount), c.a);
}`,
	}),
	// ------------------------------------------------------------ motion
	fx({
		id: "slow-push",
		name: "Slow push in",
		group: "motion",
		keywords: ["zoom", "push", "ken burns", "slow", "cinematic"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float z = 1.0 + min(u_time, 10.0) * 0.02 * u_amount;
	return tex((uv - 0.5) / z + 0.5);
}`,
	}),
	fx({
		id: "breathe",
		name: "Breathe",
		group: "motion",
		keywords: ["breathe", "pulse", "zoom", "beat"],
		animated: true,
		defaultAmount: 0.4,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float z = 1.0 + (0.5 + 0.5 * sin(u_time * 2.2)) * 0.06 * u_amount;
	return tex((uv - 0.5) / z + 0.5);
}`,
	}),
	fx({
		id: "slow-pan",
		name: "Slow pan",
		group: "motion",
		keywords: ["pan", "slide", "move", "ken burns"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float z = 1.0 + 0.12 * u_amount;
	float x = sin(u_time * 0.25) * 0.05 * u_amount;
	return tex((uv - 0.5) / z + 0.5 + vec2(x, 0.0));
}`,
	}),
	fx({
		id: "wobble",
		name: "Wobble",
		group: "motion",
		keywords: ["wobble", "tilt", "rock", "funny", "drunk"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float a = sin(u_time * 3.0) * 0.06 * u_amount;
	vec2 p = (uv - 0.5) * aspect();
	p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / (1.0 + 0.1 * u_amount);
	return tex(p / aspect() + 0.5);
}`,
	}),
	fx({
		id: "bounce-loop",
		name: "Bounce",
		group: "motion",
		keywords: ["bounce", "jump", "hop", "beat"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float y = abs(sin(u_time * 4.0)) * 0.05 * u_amount;
	float z = 1.0 + 0.1 * u_amount;
	return tex((uv - 0.5) / z + 0.5 - vec2(0.0, y));
}`,
	}),
	// ------------------------------------------------------------ party
	fx({
		id: "rainbow-wave",
		name: "Rainbow wave",
		group: "party",
		keywords: ["rainbow", "wave", "colour", "pride", "trippy"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 rb = 0.5 + 0.5 * cos(6.2832 * (uv.x + uv.y * 0.5 - u_time * 0.3 + vec3(0.0, 0.33, 0.67)));
	return vec4(mix(c.rgb, c.rgb * rb * 1.4, u_amount), c.a);
}`,
	}),
	fx({
		id: "color-strobe",
		name: "Colour strobe",
		group: "party",
		keywords: ["strobe", "colour", "flash", "club", "beat"],
		animated: true,
		defaultAmount: 0.5,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float k = floor(u_time * 6.0);
	vec3 col = 0.5 + 0.5 * cos(6.2832 * (hash(vec2(k, 3.0)) + vec3(0.0, 0.33, 0.67)));
	float on = step(0.5, fract(u_time * 6.0));
	return vec4(mix(c.rgb, c.rgb * col * 1.6, on * u_amount), c.a);
}`,
	}),
	// ------------------------------------------------------------ frame
	fx({
		id: "polaroid",
		name: "Instant photo",
		group: "frame",
		keywords: ["polaroid", "instant", "photo", "frame", "white border"],
		animated: false,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float side = 0.05 * u_amount;
	float bottom = 0.16 * u_amount;
	float top = 0.05 * u_amount;
	vec2 inner = vec2((uv.x - side) / (1.0 - 2.0 * side), (uv.y - bottom) / (1.0 - bottom - top));
	if (inner.x < 0.0 || inner.x > 1.0 || inner.y < 0.0 || inner.y > 1.0) return vec4(0.97, 0.96, 0.93, 1.0);
	return tex(inner);
}`,
	}),
	fx({
		id: "film-strip",
		name: "Film strip",
		group: "frame",
		keywords: ["film", "strip", "sprocket", "cinema", "35mm"],
		animated: true,
		defaultAmount: 1,
		glsl: /* glsl */ `
vec4 fx(vec2 uv) {
	float band = 0.11 * u_amount;
	if (uv.y > band && uv.y < 1.0 - band) return tex(vec2(uv.x, (uv.y - band) / (1.0 - 2.0 * band)));
	vec2 p = vec2(fract(uv.x * 16.0 + u_time * 0.5), fract(uv.y < 0.5 ? uv.y / max(band, 1e-4) : (1.0 - uv.y) / max(band, 1e-4)));
	float hole = step(abs(p.x - 0.5), 0.25) * step(abs(p.y - 0.5), 0.22);
	return vec4(vec3(0.05) + hole * 0.9, 1.0);
}`,
	}),
];
