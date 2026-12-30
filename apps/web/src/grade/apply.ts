// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Applies a clip's grade on the GPU: the grade is baked into a 33³ table
 * (./lut.ts) and each pixel looks itself up with trilinear filtering.
 * Two output canvases alternate per clip because the compositor caches
 * textures by object identity.
 */
import { ChipMap, noteMishap } from "@/services/renderer/chip";
import { bakeGradeLut } from "./lut";
import { type ClipGrade, isGradeActive, LUT_SIZE } from "./types";

type GL = WebGL2RenderingContext;

interface GradeEngine {
	canvas: OffscreenCanvas;
	gl: GL;
	program: WebGLProgram;
	quad: WebGLBuffer;
	source: WebGLTexture;
	lut: WebGLTexture;
	lutKey: string;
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

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D u_tex;
uniform sampler3D u_lut;
uniform float u_size;
in vec2 v_uv;
out vec4 outColor;
void main() {
	vec4 c = texture(u_tex, v_uv);
	vec3 coord = clamp(c.rgb, 0.0, 1.0) * ((u_size - 1.0) / u_size) + 0.5 / u_size;
	outColor = vec4(texture(u_lut, coord).rgb, c.a);
}`;

let engine: GradeEngine | null | undefined;
const surfaces = new ChipMap<object, Surface>();
const gradeKeys = new WeakMap<ClipGrade, string>();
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

/** Cheap stable key; the LUT data is hashed instead of copied. */
export function gradeKey(grade: ClipGrade): string {
	const cached = gradeKeys.get(grade);
	if (cached) return cached;
	const { lut, ...rest } = grade;
	let lutPart = "";
	if (lut) {
		let h = 2166136261;
		const step = Math.max(1, Math.floor(lut.data.length / 4096));
		for (let i = 0; i < lut.data.length; i += step) {
			h ^= lut.data.charCodeAt(i);
			h = Math.imul(h, 16777619);
		}
		lutPart = `${lut.size}:${lut.data.length}:${h >>> 0}`;
	}
	const key = `${JSON.stringify(rest)}|${lutPart}`;
	gradeKeys.set(grade, key);
	return key;
}

function createEngine(): GradeEngine | null {
	if (typeof OffscreenCanvas === "undefined") return null;
	const canvas = new OffscreenCanvas(16, 16);
	const gl = canvas.getContext("webgl2", {
		premultipliedAlpha: false,
		alpha: true,
		antialias: false,
		preserveDrawingBuffer: true,
	}) as GL | null;
	if (!gl) return null;
	const compile = (type: number, src: string) => {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, src);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			console.error("Grade shader failed:", gl.getShaderInfoLog(shader));
			return null;
		}
		return shader;
	};
	const vs = compile(gl.VERTEX_SHADER, VERTEX);
	const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
	const program = gl.createProgram();
	if (!vs || !fs || !program) return null;
	gl.attachShader(program, vs);
	gl.attachShader(program, fs);
	gl.bindAttribLocation(program, 0, "a_pos");
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

	const quad = gl.createBuffer();
	const source = gl.createTexture();
	const lut = gl.createTexture();
	if (!quad || !source || !lut) return null;
	gl.bindBuffer(gl.ARRAY_BUFFER, quad);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
	gl.bindTexture(gl.TEXTURE_2D, source);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.bindTexture(gl.TEXTURE_3D, lut);
	gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
		gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE);
	}
	return { canvas, gl, program, quad, source, lut, lutKey: "" };
}

let worked = false;

/** Null when there is no graphics chip, or none just now: then the picture is marked to be drawn again. */
function getEngine(): GradeEngine | null {
	if (engine?.gl.isContextLost()) {
		noteMishap();
		engine = undefined;
	}
	if (engine === undefined) {
		try {
			engine = createEngine();
		} catch (error) {
			console.error("Colour grading unavailable:", error);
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

const bakedTables = new Map<string, Uint8Array>();

function bakedTable(key: string, grade: ClipGrade): Uint8Array {
	let table = bakedTables.get(key);
	if (!table) {
		table = bakeGradeLut(grade);
		if (bakedTables.size > 24) bakedTables.clear();
		bakedTables.set(key, table);
	}
	return table;
}

export function applyGrade({
	owner,
	source,
	width,
	height,
	grade,
	frameKey,
}: {
	owner: object;
	source: CanvasImageSource;
	width: number;
	height: number;
	grade: ClipGrade | undefined;
	frameKey: string | number;
}): CanvasImageSource {
	if (!grade || !isGradeActive(grade) || width < 2 || height < 2) return source;
	const e = getEngine();
	if (!e) return source;
	const gKey = gradeKey(grade);
	const key = `${gKey}|${sourceId(source as object)}|${frameKey}|${width}x${height}`;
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
		if (e.lutKey !== gKey) {
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_3D, e.lut);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
			gl.texImage3D(
				gl.TEXTURE_3D,
				0,
				gl.RGBA8,
				LUT_SIZE,
				LUT_SIZE,
				LUT_SIZE,
				0,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				bakedTable(gKey, grade),
			);
			e.lutKey = gKey;
		}
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, e.source);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
	} catch (error) {
		console.error("Colour grading: could not read frame", error);
		return source;
	}

	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	gl.viewport(0, 0, width, height);
	gl.disable(gl.BLEND);
	gl.useProgram(e.program);
	gl.bindBuffer(gl.ARRAY_BUFFER, e.quad);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, e.source);
	gl.activeTexture(gl.TEXTURE1);
	gl.bindTexture(gl.TEXTURE_3D, e.lut);
	gl.uniform1i(gl.getUniformLocation(e.program, "u_tex"), 0);
	gl.uniform1i(gl.getUniformLocation(e.program, "u_lut"), 1);
	gl.uniform1f(gl.getUniformLocation(e.program, "u_size"), LUT_SIZE);
	gl.clearColor(0, 0, 0, 0);
	gl.clear(gl.COLOR_BUFFER_BIT);
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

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
