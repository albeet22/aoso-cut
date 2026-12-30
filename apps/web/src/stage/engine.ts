// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Draws one layer into the frame the way a camera would see it: turned in
 * space, out of focus, or smeared by its own movement while the shutter is
 * open. The compositor can only place flat, still layers, so these are drawn
 * here first and handed to it as a picture of the whole frame.
 *
 * For every pixel of the frame the shader looks up where in the layer it comes
 * from, once for each moment of the shutter and each point of the lens, and
 * averages what it finds.
 */
import { careTaken, drawInPieces, noteMishap } from "@/services/renderer/chip";
import { invertHomography, project, type FrameSize, type Homography } from "./matrix";

export type Edges = "mirror" | "repeat";

export interface StageLayer {
	source: CanvasImageSource;
	/** The layer's own plane, in the units its homographies take. */
	plane: FrameSize;
	/** Where the plane is while the shutter is open, first to last; one for a sharp picture. */
	flight: readonly Homography[];
	/** How many times each pixel looks along the flight. */
	looks: number;
	/** What is sharp (one over the distance), and how soft the rest gets in pixels. */
	focus?: { sharp: number; blur: number };
	/** The part of it that lies on a card of this size, and how its own units lie on that card. */
	card?: { size: FrameSize; onCard: Homography };
	/** Goes on for ever around its edges, turned over at each one or not. */
	edges?: Edges;
	/** Give how bright the layer is instead of its colours, as see-through white. */
	light?: boolean;
}

/** Moments of the shutter; the shader fills in what is between them. */
export const MOMENTS = 9;
/** Looks per pixel at most: along the flight and across the lens at once. */
const MAX_LOOKS = 48;
let mostLooks = MAX_LOOKS;

/** While editing, a little grain in a blur is fine if the picture keeps up; an export gets every look. */
export function limitLooks(most: number | null): void {
	mostLooks = Math.min(MAX_LOOKS, most ?? MAX_LOOKS);
}

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D layer;
uniform mat3 back[${MOMENTS}];
uniform int moments;
uniform int looks;
uniform vec2 plane;
uniform float height;
uniform vec2 focus;
uniform bool light;
uniform bool endless;
uniform mat3 card;
uniform vec2 cardSize;
out vec4 color;

void main() {
	vec2 at = vec2(gl_FragCoord.x, height - gl_FragCoord.y);
	float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
	vec4 sum = vec4(0.0);
	for (int i = 0; i < looks; i++) {
		mat3 to = back[0];
		if (moments > 1) {
			float along = (float(i) + grain) / float(looks) * float(moments - 1);
			int k = min(int(along), moments - 2);
			float part = along - float(k);
			to = back[k] * (1.0 - part) + back[k + 1] * part;
		}
		vec3 p = to * vec3(at, 1.0);
		if (p.z <= 0.0) continue;
		float spread = 1.0;
		if (focus.y > 0.0) {
			float radius = min(focus.y * abs(p.z - focus.x), 240.0);
			float part = (float(i) + 0.5) / float(looks);
			float angle = 6.2831853 * grain + float(i) * 2.3999632;
			p = to * vec3(at + radius * sqrt(part) * vec2(cos(angle), sin(angle)), 1.0);
			if (p.z <= 0.0) continue;
			spread = max(1.0, 2.2 * radius / sqrt(float(looks)));
		}
		vec2 q = p.xy / p.z;
		vec2 dx = spread * (to[0].xy - q * to[0].z) / p.z;
		vec2 dy = spread * (to[1].xy - q * to[1].z) / p.z;
		vec2 inside = endless ? vec2(1.0) : clamp((plane * 0.5 - abs(q)) / max(abs(dx) + abs(dy), vec2(1e-6)) + 0.5, 0.0, 1.0);
		if (cardSize.x > 0.0) {
			vec2 on = (card * vec3(q, 1.0)).xy;
			vec2 step = abs(mat2(card) * dx) + abs(mat2(card) * dy);
			inside *= clamp((cardSize * 0.5 - abs(on)) / max(step, vec2(1e-6)) + 0.5, 0.0, 1.0);
		}
		if (inside.x * inside.y <= 0.0) continue;
		sum += textureGrad(layer, q / plane + 0.5, dx / plane, dy / plane) * inside.x * inside.y;
	}
	color = sum / float(looks);
	if (light) color = vec4(dot(color.rgb, vec3(0.2126, 0.7152, 0.0722)));
}`;

type GL = WebGL2RenderingContext;
type Uniform = "card" | "cardSize" | "endless" | "back" | "moments" | "looks" | "plane" | "height" | "focus" | "light" | "layer";

interface Engine {
	canvas: OffscreenCanvas;
	gl: GL;
	texture: WebGLTexture;
	uniforms: Record<Uniform, WebGLUniformLocation | null>;
	largest: number;
}

let engine: Engine | null | undefined;

function createEngine(): Engine | null {
	if (typeof OffscreenCanvas === "undefined") return null;
	const canvas = new OffscreenCanvas(16, 16);
	const gl = canvas.getContext("webgl2", {
		alpha: true,
		premultipliedAlpha: true,
		antialias: false,
		depth: false,
		preserveDrawingBuffer: true,
	}) as GL | null;
	if (!gl) return null;
	const program = gl.createProgram();
	for (const [kind, text] of [
		[gl.VERTEX_SHADER, VERTEX],
		[gl.FRAGMENT_SHADER, FRAGMENT],
	] as const) {
		const shader = gl.createShader(kind);
		if (!shader) return null;
		gl.shaderSource(shader, text);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			console.error("Layers in space unavailable:", gl.getShaderInfoLog(shader));
			return null;
		}
		gl.attachShader(program, shader);
	}
	gl.bindAttribLocation(program, 0, "corner");
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		console.error("Layers in space unavailable:", gl.getProgramInfoLog(program));
		return null;
	}
	gl.useProgram(program);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.disable(gl.BLEND);
	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	const smooth = gl.getExtension("EXT_texture_filter_anisotropic");
	if (smooth) {
		const most = gl.getParameter(smooth.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
		gl.texParameterf(gl.TEXTURE_2D, smooth.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, most));
	}
	const names: Uniform[] = ["card", "cardSize", "endless", "back", "moments", "looks", "plane", "height", "focus", "light", "layer"];
	const uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
	return {
		canvas,
		gl,
		texture,
		uniforms: uniforms as Engine["uniforms"],
		largest: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
	};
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
			console.error("Layers in space unavailable:", error);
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

/** Column by column, as WebGL takes them. */
function columns(h: Homography): number[] {
	return [h[0], h[3], h[6], h[1], h[4], h[7], h[2], h[5], h[8]];
}

/** A soft lens needs many looks whatever the layer does. */
function countLooks({ focus, looks }: StageLayer): number {
	// A chip that has given up once is asked for less.
	return Math.min(mostLooks >> Math.min(2, careTaken()), focus && focus.blur > 0 ? Math.max(32, looks) : Math.max(1, looks));
}

type Target = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Draws the layer over the whole of `ctx`, which is `frame` large. */
export function drawStaged(ctx: Target, frame: FrameSize, layer: StageLayer): void {
	const back = layer.flight.slice(0, MOMENTS).flatMap((h) => {
		const there = invertHomography(h);
		return there ? [there] : [];
	});
	if (back.length === 0) return;
	const e = getEngine();
	if (!e) {
		drawFlat(ctx, layer);
		return;
	}
	const { gl, uniforms } = e;
	const width = Math.min(frame.width, e.largest);
	const height = Math.min(frame.height, e.largest);
	if (e.canvas.width !== width || e.canvas.height !== height) {
		e.canvas.width = width;
		e.canvas.height = height;
	}
	gl.viewport(0, 0, width, height);
	try {
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer.source as TexImageSource);
		gl.generateMipmap(gl.TEXTURE_2D);
	} catch (error) {
		console.error("Could not read a layer", error);
		drawFlat(ctx, layer);
		return;
	}
	gl.uniformMatrix3fv(uniforms.back, false, back.flatMap(columns));
	gl.uniform1i(uniforms.moments, back.length);
	const looks = countLooks(layer);
	gl.uniform1i(uniforms.looks, looks);
	gl.uniform2f(uniforms.plane, layer.plane.width, layer.plane.height);
	gl.uniform1f(uniforms.height, height);
	gl.uniform2f(uniforms.focus, layer.focus?.sharp ?? 1, layer.focus?.blur ?? 0);
	const wrap = layer.edges === "mirror" ? gl.MIRRORED_REPEAT : layer.edges === "repeat" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
	gl.uniformMatrix3fv(uniforms.card, false, columns(layer.card?.onCard ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]));
	gl.uniform2f(uniforms.cardSize, layer.card?.size.width ?? 0, layer.card?.size.height ?? 0);
	gl.uniform1i(uniforms.endless, layer.edges ? 1 : 0);
	gl.uniform1i(uniforms.light, layer.light ? 1 : 0);
	gl.uniform1i(uniforms.layer, 0);
	gl.clearColor(0, 0, 0, 0);
	gl.clear(gl.COLOR_BUFFER_BIT);
	// Each look reads the layer a few times over, to stay sharp at an angle.
	drawInPieces(gl, { width, height, looks: looks * 4 });
	ctx.drawImage(e.canvas, 0, 0);
	if (gl.isContextLost()) noteMishap();
}

/** Without WebGL: the layer in the right place and size, but not turned or smeared. */
function drawFlat(ctx: Target, { source, plane, flight }: StageLayer): void {
	const h = flight[Math.floor(flight.length / 2)];
	const middle = project(h, 0, 0);
	if (!middle) return;
	const k = 1 / middle.away;
	ctx.save();
	ctx.transform(
		(h[0] - middle.x * h[6]) * k,
		(h[3] - middle.y * h[6]) * k,
		(h[1] - middle.x * h[7]) * k,
		(h[4] - middle.y * h[7]) * k,
		middle.x,
		middle.y,
	);
	ctx.drawImage(source, -plane.width / 2, -plane.height / 2, plane.width, plane.height);
	ctx.restore();
}

/**
 * How many looks a movement needs so its steps do not show: about one for each
 * pixel the farthest corner travels. One is a layer standing still.
 */
export function looksFor(first: Homography, last: Homography, plane: FrameSize): number {
	let farthest = 0;
	for (const x of [-0.5, 0.5]) {
		for (const y of [-0.5, 0.5]) {
			const from = project(first, x * plane.width, y * plane.height);
			const to = project(last, x * plane.width, y * plane.height);
			if (!from || !to) return MAX_LOOKS;
			farthest = Math.max(farthest, Math.hypot(to.x - from.x, to.y - from.y));
		}
	}
	return farthest < 0.6 ? 1 : Math.min(MAX_LOOKS, Math.max(6, Math.ceil(farthest / 1.2)));
}
