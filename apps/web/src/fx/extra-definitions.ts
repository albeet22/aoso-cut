// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The third effects set: original shaders built from a few numbers each
 * (colours, sizes, positions), same format as ./definitions.ts. Every id
 * starts with "x-". In these shaders uv.y = 0 is the bottom of the frame.
 */
import type { FxDefinition, FxGroup } from "./definitions";

const out: FxDefinition[] = [];
function add(id: string, name: string, group: FxGroup, keywords: string[], glsl: string, animated = false, defaultAmount = 1) {
	out.push({ id: `x-${id}`, name, group, keywords, animated, defaultAmount, glsl });
}

/** "#rrggbb" → "vec3(r, g, b)" for GLSL. */
function v3(hex: string): string {
	const n = Number.parseInt(hex.slice(1), 16);
	const f = (v: number) => (v / 255).toFixed(3);
	return `vec3(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

// ------------------------------------------------------------------ duotone & gradient maps
const DUOTONES: Array<[string, string, string, string]> = [
	["navy-gold", "Navy & gold", "#0b1f4d", "#f5c542"],
	["purple-peach", "Purple & peach", "#3a0ca3", "#ffb38a"],
	["teal-coral", "Teal & coral", "#004e64", "#ff7f6e"],
	["black-red", "Black & red", "#0a0a0a", "#ff2d2d"],
	["green-lime", "Forest & lime", "#0b3d20", "#c7f464"],
	["blue-pink", "Blue & pink", "#1d2b99", "#ff8fc7"],
	["brown-cream", "Coffee & cream", "#3b2314", "#f4e3c3"],
	["indigo-cyan", "Indigo & cyan", "#2b0f54", "#3de8ff"],
	["red-yellow", "Red & yellow", "#9b0d1f", "#ffe14d"],
	["grey-mint", "Grey & mint", "#2f3640", "#9ff5c9"],
	["plum-orange", "Plum & orange", "#4a1942", "#ff9f1c"],
	["ocean-sand", "Ocean & sand", "#023e8a", "#f2d0a4"],
	["wine-rose", "Wine & rose", "#4c0519", "#fda4af"],
	["night-lavender", "Night & lavender", "#14112b", "#c8b6ff"],
	["olive-sun", "Olive & sun", "#3d4a14", "#ffd166"],
	["black-white-blue", "Ink & sky", "#0d1321", "#a9def9"],
];
for (const [id, name, dark, light] of DUOTONES) {
	add(`duo-${id}`, `Duotone ${name}`, "stylize", ["duotone", "two colour", "poster", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = smoothstep(0.05, 0.95, luma(c.rgb));
	return vec4(mix(c.rgb, mix(${v3(dark)}, ${v3(light)}, l), u_amount), c.a);
}`);
}
const MAPS: Array<[string, string, [string, string, string]]> = [
	["sunset", "Sunset", ["#2d0b4e", "#e8505b", "#ffd56b"]],
	["aurora", "Aurora", ["#06142e", "#1b998b", "#e2f9b8"]],
	["fire", "Fire", ["#1a0000", "#d62828", "#fcbf49"]],
	["ice", "Ice", ["#0a1128", "#3e7cb1", "#e0fbfc"]],
	["candy", "Candy", ["#5f0f40", "#ff5d8f", "#fff3b0"]],
	["forest", "Forest", ["#081c15", "#52b788", "#f1faee"]],
	["royal", "Royal", ["#10002b", "#7b2cbf", "#ffd60a"]],
	["desert", "Desert", ["#3d1f0b", "#d68c45", "#fff1d0"]],
	["cyber", "Cyber", ["#03001c", "#ff00a0", "#00fff0"]],
	["sepia-gold", "Old gold", ["#1c1306", "#9c6b30", "#f9e7b4"]],
];
for (const [id, name, [a, b, c]] of MAPS) {
	add(`map-${id}`, `${name} colour map`, "stylize", ["gradient map", "colour map", "tritone", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = luma(c.rgb);
	vec3 m = l < 0.5 ? mix(${v3(a)}, ${v3(b)}, l * 2.0) : mix(${v3(b)}, ${v3(c)}, (l - 0.5) * 2.0);
	return vec4(mix(c.rgb, m, u_amount), c.a);
}`);
}

// ------------------------------------------------------------------ colour light
const TINTS: Array<[string, string, string]> = [
	["red", "Red", "#ff3b3b"], ["orange", "Orange", "#ff8c1a"], ["gold", "Gold", "#ffc83d"], ["green", "Green", "#33d17a"],
	["teal", "Teal", "#1fc8b8"], ["blue", "Blue", "#3b82f6"], ["purple", "Purple", "#9b5cff"], ["pink", "Pink", "#ff5fb0"],
	["cyan", "Cyan", "#3de8ff"], ["magenta", "Magenta", "#ff2bd6"], ["amber", "Amber", "#ffb000"], ["mint", "Mint", "#7fffd4"],
];
for (const [id, name, color] of TINTS) {
	add(`tint-${id}`, `${name} tint`, "light", ["tint", "colour", "wash", "filter", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 tinted = c.rgb * mix(vec3(1.0), ${v3(color)} * 1.25, 0.55);
	tinted = mix(tinted, 1.0 - (1.0 - tinted) * (1.0 - ${v3(color)} * 0.25), 0.5);
	return vec4(mix(c.rgb, tinted, u_amount), c.a);
}`, false, 0.7);
}
for (const [id, name, color] of TINTS.slice(0, 8).filter(([id]) => id !== "pink").concat([["white", "White", "#ffffff"]])) {
	add(`vignette-${id}`, `${name} vignette`, "light", ["vignette", "edges", "colour", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 d = (uv - 0.5) * aspect();
	float v = smoothstep(0.35, 0.95, length(d) * 1.2);
	return vec4(mix(c.rgb, ${v3(color)} * 0.85, v * u_amount), c.a);
}`, false, 0.8);
}
for (const [id, name, color] of TINTS.slice(0, 6)) {
	add(`sweep-${id}`, `${name} light sweep`, "overlay", ["light", "sweep", "shine", "glare", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float pos = fract(u_time * 0.35) * 2.4 - 0.7;
	float band = exp(-pow((uv.x + uv.y * 0.6 - pos) * 6.0, 2.0));
	vec3 lit = 1.0 - (1.0 - c.rgb) * (1.0 - ${v3(color)} * band * 0.9);
	return vec4(mix(c.rgb, lit, u_amount), c.a);
}`, true, 0.9);
}
const LEAKS: Array<[string, string, string, string]> = [
	["warm", "Warm", "#ff6a00", "#ffd000"],
	["rose", "Rose", "#ff2e63", "#ffb3c6"],
	["violet", "Violet", "#7209b7", "#f72585"],
	["sea", "Sea", "#00b4d8", "#90e0ef"],
	["sun", "Sunny", "#ffbe0b", "#fb5607"],
	["lime", "Lime", "#80ff72", "#7ee8fa"],
	["cherry", "Cherry", "#d00000", "#ff7b00"],
	["dream", "Dream", "#c77dff", "#80ffdb"],
];
for (const [id, name, a, b] of LEAKS) {
	add(`leak-${id}`, `${name} light leak`, "overlay", ["light leak", "film", "glow", "flare", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 p1 = vec2(0.15 + 0.25 * sin(u_time * 0.5), 0.8 + 0.15 * cos(u_time * 0.4));
	vec2 p2 = vec2(0.9 + 0.1 * cos(u_time * 0.35), 0.25 + 0.2 * sin(u_time * 0.45));
	float g1 = exp(-length((uv - p1) * aspect()) * 3.2);
	float g2 = exp(-length((uv - p2) * aspect()) * 3.8);
	vec3 light = ${v3(a)} * g1 + ${v3(b)} * g2;
	vec3 lit = 1.0 - (1.0 - c.rgb) * (1.0 - clamp(light, 0.0, 1.0));
	return vec4(mix(c.rgb, lit, u_amount), c.a);
}`, true, 0.8);
}
const GLARES: Array<[string, string, number, number]> = [
	["top-left", "top left", 0.05, 0.95], ["top-right", "top right", 0.95, 0.95],
	["bottom-left", "bottom left", 0.05, 0.05], ["bottom-right", "bottom right", 0.95, 0.05],
];
for (const [id, name, x, y] of GLARES) {
	add(`glare-${id}`, `Sun glare ${name}`, "light", ["sun", "glare", "flare", "light", "corner", name], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec2 d = (uv - vec2(${x.toFixed(2)}, ${y.toFixed(2)})) * aspect();
	float r = length(d);
	float glow = exp(-r * 2.6) * (0.9 + 0.1 * sin(u_time * 2.0));
	float rays = pow(max(0.0, cos(atan(d.y, d.x) * 9.0)), 12.0) * exp(-r * 3.5) * 0.5;
	vec3 light = vec3(1.0, 0.92, 0.75) * (glow + rays);
	return vec4(mix(c.rgb, 1.0 - (1.0 - c.rgb) * (1.0 - clamp(light, 0.0, 1.0)), u_amount), c.a);
}`, true, 0.85);
}
for (const [deg, label] of [[60, "60°"], [120, "120°"], [180, "180°"], [240, "240°"], [300, "300°"]] as const) {
	add(`hue-${deg}`, `Hue shift ${label}`, "stylize", ["hue", "shift", "colour", "rotate"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	return vec4(mix(c.rgb, hueShift(c.rgb, ${((deg * Math.PI) / 180).toFixed(4)}), u_amount), c.a);
}`);
}
for (const [id, name, speed] of [["slow", "Slow colour cycle", 0.6], ["fast", "Fast colour cycle", 2.5]] as const) {
	add(`cycle-${id}`, name, "party", ["hue", "cycle", "rainbow", "colour", "loop"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	return vec4(mix(c.rgb, hueShift(c.rgb, u_time * ${speed.toFixed(2)}), u_amount), c.a);
}`, true);
}
const NEONS: Array<[string, string, string]> = [
	["pink", "Pink", "#ff2bd6"], ["cyan", "Cyan", "#22f0ff"], ["green", "Green", "#39ff14"],
	["orange", "Orange", "#ff7a00"], ["red", "Red", "#ff1744"], ["white", "White", "#ffffff"],
];
for (const [id, name, color] of NEONS) {
	add(`edges-${id}`, `${name} neon outline`, "stylize", ["neon", "edges", "outline", "glow", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float e = smoothstep(0.08, 0.45, sobel(uv));
	vec3 neon = ${v3(color)} * e * 1.4 + c.rgb * 0.12;
	return vec4(mix(c.rgb, neon, u_amount), c.a);
}`);
}
for (const levels of [3, 4, 6]) {
	add(`posterize-${levels}`, `Posterize ×${levels}`, "stylize", ["posterize", "levels", "poster", "flat"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	vec3 p = floor(c.rgb * ${levels.toFixed(1)} + 0.5) / ${levels.toFixed(1)};
	return vec4(mix(c.rgb, p, u_amount), c.a);
}`);
}
for (const [id, name, color] of [["red", "Red", "#e63946"], ["blue", "Blue", "#1d3557"], ["black", "Black", "#111111"]] as const) {
	add(`halftone-${id}`, `${name} halftone`, "stylize", ["halftone", "dots", "comic", "print", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float cell = max(4.0, 9.0 * u_res.x / 1280.0);
	vec2 p = uv * u_res;
	mat2 rot = mat2(0.7071, -0.7071, 0.7071, 0.7071);
	vec2 q = rot * p / cell;
	vec2 centre = (floor(q) + 0.5);
	float l = luma(tex(clamp(inverse(rot) * centre * cell / u_res, 0.0, 1.0)).rgb);
	float r = sqrt(1.0 - l) * 0.62;
	float dotMask = 1.0 - smoothstep(r - 0.06, r + 0.06, length(q - centre));
	vec3 paper = vec3(0.98, 0.96, 0.9);
	return vec4(mix(c.rgb, mix(paper, ${v3(color)}, dotMask), u_amount), c.a);
}`);
}
for (const [id, name, size] of [["small", "Mosaic small", 10], ["medium", "Mosaic medium", 22], ["large", "Mosaic large", 44]] as const) {
	add(`mosaic-${id}`, name, "glitch", ["mosaic", "pixel", "blocks", "censor"], /* glsl */ `
vec4 fx(vec2 uv) {
	float cell = max(2.0, ${size.toFixed(1)} * u_res.x / 1280.0);
	vec2 g = (floor(uv * u_res / cell) + 0.5) * cell / u_res;
	vec4 c = tex(uv);
	return vec4(mix(c.rgb, tex(g).rgb, u_amount), c.a);
}`);
}

// ------------------------------------------------------------------ retro
add("terminal-green", "Terminal green", "retro", ["terminal", "green", "monitor", "hacker", "crt"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = luma(c.rgb);
	float line = 0.75 + 0.25 * sin(uv.y * u_res.y * 1.6);
	vec3 g = vec3(0.1, 1.0, 0.35) * l * line * 1.2;
	return vec4(mix(c.rgb, g, u_amount), c.a);
}`);
add("amber-monitor", "Amber monitor", "retro", ["amber", "monitor", "terminal", "crt", "orange"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float l = luma(c.rgb);
	float line = 0.75 + 0.25 * sin(uv.y * u_res.y * 1.6);
	vec3 g = vec3(1.0, 0.68, 0.1) * l * line * 1.2;
	return vec4(mix(c.rgb, g, u_amount), c.a);
}`);
for (const [id, name, strength] of [["fine", "Fine grain", 0.08], ["heavy", "Heavy grain", 0.22]] as const) {
	add(`grain-${id}`, name, "retro", ["grain", "noise", "film", "texture"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float n = hash(uv * u_res + fract(u_time * 24.0) * 97.0) - 0.5;
	return vec4(c.rgb + n * ${strength.toFixed(2)} * u_amount * 2.0, c.a);
}`, true);
}
add("tv-static", "TV static", "glitch", ["static", "snow", "tv", "noise", "no signal"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	float n = hash(floor(uv * u_res / 2.0) + floor(u_time * 30.0) * 13.0);
	float roll = smoothstep(0.0, 0.04, abs(fract(uv.y + u_time * 0.4) - 0.5));
	return vec4(mix(c.rgb, vec3(n) * roll, u_amount), c.a);
}`, true, 0.5);
for (const [id, name, px] of [["light", "Colour fringe light", 3], ["medium", "Colour fringe", 7], ["strong", "Colour fringe strong", 14]] as const) {
	add(`fringe-${id}`, name, "glitch", ["chromatic", "aberration", "rgb", "fringe", "lens"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 d = (uv - 0.5);
	vec2 o = d * ${px.toFixed(1)} * u_amount / u_res.x * 4.0;
	vec4 c = tex(uv);
	return vec4(tex(uv + o).r, c.g, tex(uv - o).b, c.a);
}`);
}
add("glitch-burst", "Glitch bursts", "glitch", ["glitch", "burst", "rgb", "random", "digital"], /* glsl */ `
vec4 fx(vec2 uv) {
	float t = floor(u_time * 12.0);
	float on = step(0.82, hash(vec2(t, 4.0)));
	float row = floor(uv.y * 24.0);
	float shift = (hash(vec2(row, t)) - 0.5) * 0.08 * on * u_amount;
	vec4 c = tex(uv + vec2(shift, 0.0));
	float split = 0.012 * on * u_amount;
	return vec4(tex(uv + vec2(shift + split, 0.0)).r, c.g, tex(uv + vec2(shift - split, 0.0)).b, c.a);
}`, true);

// ------------------------------------------------------------------ distort
const MIRRORS: Array<[string, string, string]> = [
	["left", "Mirror left half", "vec2(uv.x < 0.5 ? uv.x : 1.0 - uv.x, uv.y)"],
	["right", "Mirror right half", "vec2(uv.x > 0.5 ? uv.x : 1.0 - uv.x, uv.y)"],
	["top", "Mirror top half", "vec2(uv.x, uv.y > 0.5 ? uv.y : 1.0 - uv.y)"],
	["bottom", "Mirror bottom half", "vec2(uv.x, uv.y < 0.5 ? uv.y : 1.0 - uv.y)"],
	["quad", "Four-way mirror", "vec2(uv.x < 0.5 ? uv.x : 1.0 - uv.x, uv.y < 0.5 ? uv.y : 1.0 - uv.y)"],
];
for (const [id, name, expr] of MIRRORS) {
	add(`mirror-${id}`, name, "distort", ["mirror", "reflect", "symmetry", id], /* glsl */ `
vec4 fx(vec2 uv) {
	vec4 c = tex(uv);
	return mix(c, tex(${expr}), u_amount);
}`);
}
for (const n of [4, 6, 10, 12]) {
	add(`kaleido-${n}`, `Kaleidoscope ×${n}`, "distort", ["kaleidoscope", "mandala", "symmetry", "trippy"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 p = (uv - 0.5) * aspect();
	float r = length(p);
	float a = atan(p.y, p.x) + u_time * 0.15;
	float seg = 6.28318 / ${n.toFixed(1)};
	a = mod(a, seg);
	a = abs(a - seg * 0.5);
	vec2 q = vec2(cos(a), sin(a)) * r / aspect() + 0.5;
	return mix(tex(uv), tex(q), u_amount);
}`, true);
}
for (const [id, name, freq, amp] of [["gentle", "Gentle waves", 8, 0.006], ["strong", "Strong waves", 16, 0.016]] as const) {
	add(`ripple-${id}`, name, "distort", ["ripple", "water", "wave", "wobble"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 o = vec2(sin(uv.y * ${freq.toFixed(1)} + u_time * 2.5), cos(uv.x * ${freq.toFixed(1)} + u_time * 2.0)) * ${amp.toFixed(3)} * u_amount;
	return tex(uv + o);
}`, true);
}

// ------------------------------------------------------------------ blur
for (const [id, name, radius] of [["soft", "Soft blur", 1.5], ["strong", "Strong blur", 4.0]] as const) {
	add(`blur-${id}`, name, "light", ["blur", "soft", "defocus", "background"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 px = ${radius.toFixed(1)} * u_amount * vec2(1.0) / u_res * (u_res.x / 640.0);
	vec4 s = vec4(0.0);
	float total = 0.0;
	for (int x = -3; x <= 3; x++) {
		for (int y = -3; y <= 3; y++) {
			float w = exp(-float(x * x + y * y) / 8.0);
			s += tex(uv + vec2(float(x), float(y)) * px) * w;
			total += w;
		}
	}
	return s / total;
}`);
}
add("blur-edges", "Blurred edges", "light", ["blur", "edges", "focus", "dream", "vignette"], /* glsl */ `
vec4 fx(vec2 uv) {
	float amt = smoothstep(0.25, 0.75, length((uv - 0.5) * aspect()) * 1.3) * u_amount;
	vec2 px = 3.0 * amt / u_res * (u_res.x / 640.0);
	vec4 s = vec4(0.0);
	float total = 0.0;
	for (int x = -3; x <= 3; x++) {
		for (int y = -3; y <= 3; y++) {
			float w = exp(-float(x * x + y * y) / 8.0);
			s += tex(uv + vec2(float(x), float(y)) * px) * w;
			total += w;
		}
	}
	return s / total;
}`);

// ------------------------------------------------------------------ motion
for (const [id, name, bpm] of [["90", "Beat pulse 90 BPM", 90], ["120", "Beat pulse 120 BPM", 120], ["140", "Beat pulse 140 BPM", 140]] as const) {
	add(`pulse-${id}`, name, "motion", ["pulse", "beat", "zoom", "bpm", "music"], /* glsl */ `
vec4 fx(vec2 uv) {
	float beat = fract(u_time * ${(bpm / 60).toFixed(4)});
	float z = 1.0 + 0.06 * u_amount * exp(-beat * 6.0);
	return tex((uv - 0.5) / z + 0.5);
}`, true);
}
for (const [id, name, amount] of [["gentle", "Gentle handheld", 0.004], ["run", "Running camera", 0.014]] as const) {
	add(`handheld-${id}`, name, "motion", ["handheld", "camera", "shake", "drift"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 o = vec2(noise(vec2(u_time * 1.3, 1.0)) - 0.5, noise(vec2(u_time * 1.1, 7.0)) - 0.5) * ${amount.toFixed(3)} * 4.0 * u_amount;
	return tex((uv - 0.5) / (1.0 + ${(amount * 6).toFixed(3)}) + 0.5 + o);
}`, true);
}

// ------------------------------------------------------------------ frames
const BARS: Array<[string, string, number]> = [
	["185", "Widescreen 1.85", 1.85],
	["200", "Widescreen 2:1", 2.0],
	["276", "Ultra wide 2.76", 2.76],
];
for (const [id, name, ratio] of BARS) {
	add(`bars-${id}`, name, "frame", ["letterbox", "cinema", "bars", "widescreen", "movie"], /* glsl */ `
vec4 fx(vec2 uv) {
	float frameRatio = u_res.x / u_res.y;
	float keep = clamp(frameRatio / ${ratio.toFixed(2)}, 0.0, 1.0);
	float bar = (1.0 - keep) * 0.5 * u_amount;
	vec4 c = tex(uv);
	return (uv.y < bar || uv.y > 1.0 - bar) ? vec4(0.0, 0.0, 0.0, 1.0) : c;
}`);
}
for (const [id, name, ratio] of [["43", "4:3 pillars", 4 / 3], ["11", "Square frame", 1]] as const) {
	add(`pillars-${id}`, name, "frame", ["pillarbox", "bars", "frame", "classic", id === "11" ? "square" : "4:3"], /* glsl */ `
vec4 fx(vec2 uv) {
	float frameRatio = u_res.x / u_res.y;
	float keep = clamp(${ratio.toFixed(4)} / frameRatio, 0.0, 1.0);
	float bar = (1.0 - keep) * 0.5 * u_amount;
	vec4 c = tex(uv);
	return (uv.x < bar || uv.x > 1.0 - bar) ? vec4(0.0, 0.0, 0.0, 1.0) : c;
}`);
}
const BORDERS: Array<[string, string, string]> = [
	["white", "White", "#ffffff"], ["black", "Black", "#000000"], ["cream", "Cream", "#f6edd9"],
	["pink", "Pink", "#ff8fc7"], ["blue", "Blue", "#3b82f6"], ["yellow", "Yellow", "#ffd400"],
];
for (const [id, name, color] of BORDERS) {
	add(`border-${id}`, `${name} border`, "frame", ["border", "frame", "edge", name.toLowerCase()], /* glsl */ `
vec4 fx(vec2 uv) {
	float m = 0.035 * u_amount;
	vec2 inner = (uv - m * vec2(u_res.y / u_res.x, 1.0)) / (1.0 - 2.0 * m * vec2(u_res.y / u_res.x, 1.0));
	vec2 px = inner * u_res;
	vec2 edge = min(px, u_res - px);
	float r = 0.04 * u_res.y;
	vec2 corner = max(vec2(r) - edge, 0.0);
	bool outside = inner.x < 0.0 || inner.x > 1.0 || inner.y < 0.0 || inner.y > 1.0 || length(corner) > r;
	return outside ? vec4(${v3(color)}, 1.0) : tex(inner);
}`);
}
add("split-2v", "Split 2 (top & bottom)", "frame", ["split", "two", "stack", "duplicate"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 q = vec2(uv.x, fract(uv.y * 2.0) * 0.5 + 0.25);
	return mix(tex(uv), tex(q), u_amount);
}`);
add("split-3", "Split 3 side by side", "frame", ["split", "three", "triple", "columns"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 q = vec2(fract(uv.x * 3.0) / 3.0 + 1.0 / 3.0, uv.y);
	return mix(tex(uv), tex(q), u_amount);
}`);
add("split-3v", "Split 3 stacked", "frame", ["split", "three", "triple", "rows"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 q = vec2(uv.x, fract(uv.y * 3.0) / 3.0 + 1.0 / 3.0);
	return mix(tex(uv), tex(q), u_amount);
}`);
add("split-9", "Split 9 grid", "frame", ["split", "nine", "grid", "tiles", "3x3"], /* glsl */ `
vec4 fx(vec2 uv) {
	vec2 q = fract(uv * 3.0);
	return mix(tex(uv), tex(q), u_amount);
}`);

export const EXTRA_FX: FxDefinition[] = out;
