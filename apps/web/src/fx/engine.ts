// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * WebGL2 engine for clip video effects.
 *
 * One shared GL context renders every clip's effect chain (ping-ponging
 * between two framebuffers), then the result is copied into one of two
 * per-clip output canvases. The compositor caches textures by object
 * identity, so alternating outputs guarantees it notices new pixels.
 */
import { ChipMap, drawInPieces, noteMishap } from "@/services/renderer/chip";
import { type ClipFx, FX_HEADER, getFxDefinition } from "./definitions";

type GL = WebGL2RenderingContext;

interface Engine {
	canvas: OffscreenCanvas;
	gl: GL;
	quad: WebGLBuffer;
	programs: Map<string, WebGLProgram | null>;
	source: WebGLTexture;
	targets: Array<{ tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }>;
}

interface Surface {
	outputs: [OffscreenCanvas | null, OffscreenCanvas | null];
	index: number;
	lastKey: string;
	lastOutput: OffscreenCanvas | null;
}

const VERTEX = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
	v_uv = a_pos * 0.5 + 0.5;
	gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

let engine: Engine | null | undefined;
const surfaces = new ChipMap<object, Surface>();
const sourceIds = new WeakMap<object, number>();
let nextSourceId = 1;

function sourceId(source: object): number {
	let id = sourceIds.get(source);
	if (!id) {
		id = nextSourceId++;
		sourceIds.set(source, id);
	}
	return id;
}

function createEngine(): Engine | null {
	if (typeof OffscreenCanvas === "undefined") return null;
	const canvas = new OffscreenCanvas(16, 16);
	const gl = canvas.getContext("webgl2", {
		premultipliedAlpha: false,
		alpha: true,
		antialias: false,
		preserveDrawingBuffer: true,
	}) as GL | null;
	if (!gl) return null;
	const quad = gl.createBuffer();
	const source = gl.createTexture();
	if (!quad || !source) return null;
	gl.bindBuffer(gl.ARRAY_BUFFER, quad);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
	setupTexture(gl, source);
	return { canvas, gl, quad, programs: new Map(), source, targets: [] };
}

function setupTexture(gl: GL, tex: WebGLTexture) {
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

let worked = false;

/** Null when there is no graphics chip, or none just now: then the picture is marked to be drawn again. */
function getEngine(): Engine | null {
	if (engine?.gl.isContextLost()) {
		noteMishap();
		engine = undefined;
	}
	if (engine === undefined) {
		try {
			engine = createEngine();
		} catch (error) {
			console.error("Video effects unavailable:", error);
			engine = null;
		}
		if (engine) worked = true;
		else if (worked) {
			// It is only away for a while.
			noteMishap();
			engine = undefined;
		}
	}
	return engine ?? null;
}

/** Effects that look at the picture many times for every pixel; the others do a handful of times. */
const MANY_LOOKS: Record<string, number> = {
	"privacy-blur": 81,
	"tilt-shift": 65,
	"oil-paint": 64,
	glow: 48,
	dreamy: 24,
	"directional-blur": 20,
	"zoom-blur": 16,
	bokeh: 18,
};
const FEW_LOOKS = 5;

function compile(gl: GL, type: number, src: string): WebGLShader | null {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, src);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		console.error("Effect shader failed to compile:", gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

function getProgram(e: Engine, type: string): WebGLProgram | null {
	if (e.programs.has(type)) return e.programs.get(type) ?? null;
	const def = getFxDefinition(type);
	let program: WebGLProgram | null = null;
	if (def) {
		const { gl } = e;
		const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
		const fs = compile(gl, gl.FRAGMENT_SHADER, `${FX_HEADER}\n${def.glsl}\nvoid main() { outColor = fx(v_uv); }`);
		if (vs && fs) {
			program = gl.createProgram();
			if (program) {
				gl.attachShader(program, vs);
				gl.attachShader(program, fs);
				gl.bindAttribLocation(program, 0, "a_pos");
				gl.linkProgram(program);
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
					console.error("Effect program failed to link:", gl.getProgramInfoLog(program));
					program = null;
				}
			}
		}
	}
	e.programs.set(type, program);
	return program;
}

function getTarget(e: Engine, i: number, w: number, h: number) {
	const { gl } = e;
	let target = e.targets[i];
	if (!target) {
		const tex = gl.createTexture();
		const fbo = gl.createFramebuffer();
		if (!tex || !fbo) return null;
		setupTexture(gl, tex);
		target = { tex, fbo, w: 0, h: 0 };
		e.targets[i] = target;
	}
	if (target.w !== w || target.h !== h) {
		gl.bindTexture(gl.TEXTURE_2D, target.tex);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.tex, 0);
		target.w = w;
		target.h = h;
	}
	return target;
}

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/** #rrggbb to 0..1 floats; green when missing or malformed. */
export function hexToRgb(hex: string | undefined): [number, number, number] {
	const match = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
	if (!match) return [0, 1, 0];
	const value = Number.parseInt(match[1], 16);
	return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function activeFx(fx: ClipFx[] | undefined): ClipFx[] {
	return (fx ?? []).filter((item) => item.enabled && item.amount > 0.001 && getFxDefinition(item.type));
}

/**
 * Run `fx` over `source`. Returns the source untouched when there is nothing
 * to do or WebGL2 is unavailable.
 */
export function applyClipFx({
	owner,
	source,
	width,
	height,
	fx,
	time,
	frameKey,
}: {
	owner: object;
	source: CanvasImageSource;
	width: number;
	height: number;
	fx: ClipFx[] | undefined;
	/** Seconds since the clip started (drives animated effects). */
	time: number;
	frameKey: string | number;
}): CanvasImageSource {
	const chain = activeFx(fx);
	if (chain.length === 0 || width < 2 || height < 2) return source;
	const e = getEngine();
	if (!e) return source;

	const chainKey = chain
		.map((item) => {
			const animated = getFxDefinition(item.type)?.animated;
			const t = animated ? Math.round((item.time ?? time) * 60) : 0;
			const r = item.region;
			const key =
				(item.color ? `:${item.color}:${item.soft ?? 0}:${item.spill ?? 0}` : "") +
				(r ? `:${r.x.toFixed(4)},${r.y.toFixed(4)},${r.w.toFixed(3)},${r.h.toFixed(3)},${r.oval ? 1 : 0}` : "");
			return `${item.type}:${item.amount.toFixed(3)}:${t}${key}`;
		})
		.join(",");
	const timeKey = 0;
	const key = `${chainKey}|${sourceId(source as object)}|${frameKey}|${timeKey}|${width}x${height}`;

	let surface = surfaces.get(owner);
	if (!surface) {
		surface = { outputs: [null, null], index: 0, lastKey: "", lastOutput: null };
		surfaces.set(owner, surface);
	}
	if (key === surface.lastKey && surface.lastOutput) return surface.lastOutput;

	const { gl } = e;
	if (e.canvas.width !== width || e.canvas.height !== height) {
		e.canvas.width = width;
		e.canvas.height = height;
	}

	try {
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, e.source);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
	} catch (error) {
		console.error("Video effects: could not read frame", error);
		return source;
	}

	gl.bindBuffer(gl.ARRAY_BUFFER, e.quad);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.disable(gl.BLEND);
	gl.viewport(0, 0, width, height);

	let input = e.source;
	for (let i = 0; i < chain.length; i++) {
		const item = chain[i];
		const program = getProgram(e, item.type);
		if (!program) continue;
		const isLast = i === chain.length - 1;
		const target = isLast ? null : getTarget(e, i % 2, width, height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
		gl.useProgram(program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, input);
		gl.uniform1i(gl.getUniformLocation(program, "u_tex"), 0);
		gl.uniform2f(gl.getUniformLocation(program, "u_res"), width, height);
		gl.uniform1f(gl.getUniformLocation(program, "u_time"), item.time ?? time);
		gl.uniform1f(gl.getUniformLocation(program, "u_amount"), Math.min(1, Math.max(0, item.amount)));
		const [r, g, b] = hexToRgb(item.color);
		gl.uniform3f(gl.getUniformLocation(program, "u_color"), r, g, b);
		gl.uniform1f(gl.getUniformLocation(program, "u_soft"), clamp01(item.soft ?? 0.2));
		gl.uniform1f(gl.getUniformLocation(program, "u_spill"), clamp01(item.spill ?? 0.5));
		const region = item.region ?? { x: 0.5, y: 0.5, w: 2, h: 2 };
		// Texture coordinates start at the bottom-left; regions are measured from the top.
		gl.uniform4f(gl.getUniformLocation(program, "u_region"), region.x, 1 - region.y, region.w, region.h);
		gl.uniform1f(gl.getUniformLocation(program, "u_oval"), region.oval ? 1 : 0);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		drawInPieces(gl, { width, height, looks: MANY_LOOKS[item.type] ?? FEW_LOOKS });
		if (target) input = target.tex;
	}

	surface.index = (surface.index + 1) % 2;
	let out = surface.outputs[surface.index];
	if (!out || out.width !== width || out.height !== height) {
		out = new OffscreenCanvas(width, height);
		surface.outputs[surface.index] = out;
	}
	const ctx = out.getContext("2d");
	if (!ctx) return source;
	ctx.clearRect(0, 0, width, height);
	ctx.drawImage(e.canvas, 0, 0);
	if (gl.isContextLost()) {
		noteMishap();
		return source;
	}

	surface.lastKey = key;
	surface.lastOutput = out;
	return out;
}

/** Compile every effect once; returns ids that failed (used by tests). */
export function compileAllFx(ids: string[]): string[] {
	const e = getEngine();
	if (!e) return ids;
	return ids.filter((id) => !getProgram(e, id));
}
