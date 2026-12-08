// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Reading .cube LUT files (the common format from Resolve, Premiere, etc.)
 * and storing them compactly in the project.
 */
import { LUT_SIZE, type GradeLut } from "./types";

export interface CubeLut {
	size: number;
	/** RGB triples, red changing fastest, values 0..1. */
	data: Float32Array;
}

export class CubeError extends Error {}

/** Parses a 3D .cube file. Throws CubeError with a readable message. */
export function parseCube(text: string): CubeLut {
	let size = 0;
	let min = [0, 0, 0];
	let max = [1, 1, 1];
	const values: number[] = [];
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const upper = line.toUpperCase();
		if (upper.startsWith("TITLE")) continue;
		if (upper.startsWith("LUT_1D_SIZE")) throw new CubeError("1D LUTs are not supported; use a 3D .cube file");
		if (upper.startsWith("LUT_3D_SIZE")) {
			size = Number.parseInt(line.split(/\s+/)[1], 10);
			continue;
		}
		if (upper.startsWith("DOMAIN_MIN")) {
			min = line.split(/\s+/).slice(1, 4).map(Number);
			continue;
		}
		if (upper.startsWith("DOMAIN_MAX")) {
			max = line.split(/\s+/).slice(1, 4).map(Number);
			continue;
		}
		if (/^[A-Z_]/.test(upper)) continue; // other keywords
		const parts = line.split(/\s+/);
		if (parts.length < 3) continue;
		for (let i = 0; i < 3; i++) values.push(Number(parts[i]));
	}
	if (!Number.isFinite(size) || size < 2 || size > 256) throw new CubeError("Missing or invalid LUT_3D_SIZE");
	if (values.length < size * size * size * 3) throw new CubeError("The LUT file is incomplete");
	if (values.some((v) => !Number.isFinite(v))) throw new CubeError("The LUT file has invalid numbers");
	const data = new Float32Array(size * size * size * 3);
	for (let i = 0; i < data.length; i++) {
		const c = i % 3;
		const span = max[c] - min[c] || 1;
		data[i] = (values[i] - min[c]) / span;
	}
	return { size, data };
}

/** Trilinear lookup; r, g, b in 0..1. */
export function sampleCube(lut: CubeLut, r: number, g: number, b: number, out: number[] | Float32Array): void {
	const n = lut.size;
	const fr = clamp(r) * (n - 1);
	const fg = clamp(g) * (n - 1);
	const fb = clamp(b) * (n - 1);
	const r0 = Math.min(n - 2, Math.floor(fr));
	const g0 = Math.min(n - 2, Math.floor(fg));
	const b0 = Math.min(n - 2, Math.floor(fb));
	const dr = fr - r0;
	const dg = fg - g0;
	const db = fb - b0;
	const d = lut.data;
	for (let c = 0; c < 3; c++) {
		const at = (ri: number, gi: number, bi: number) => d[((bi * n + gi) * n + ri) * 3 + c];
		const c00 = at(r0, g0, b0) * (1 - dr) + at(r0 + 1, g0, b0) * dr;
		const c10 = at(r0, g0 + 1, b0) * (1 - dr) + at(r0 + 1, g0 + 1, b0) * dr;
		const c01 = at(r0, g0, b0 + 1) * (1 - dr) + at(r0 + 1, g0, b0 + 1) * dr;
		const c11 = at(r0, g0 + 1, b0 + 1) * (1 - dr) + at(r0 + 1, g0 + 1, b0 + 1) * dr;
		const c0 = c00 * (1 - dg) + c10 * dg;
		const c1 = c01 * (1 - dg) + c11 * dg;
		out[c] = c0 * (1 - db) + c1 * db;
	}
}

/** Resamples to `size` (default LUT_SIZE) so every stored LUT is the same size. */
export function resampleCube(lut: CubeLut, size = LUT_SIZE): CubeLut {
	if (lut.size === size) return lut;
	const data = new Float32Array(size * size * size * 3);
	const px = [0, 0, 0];
	let i = 0;
	for (let b = 0; b < size; b++) {
		for (let g = 0; g < size; g++) {
			for (let r = 0; r < size; r++) {
				sampleCube(lut, r / (size - 1), g / (size - 1), b / (size - 1), px);
				data[i++] = px[0];
				data[i++] = px[1];
				data[i++] = px[2];
			}
		}
	}
	return { size, data };
}

/** Stores a LUT as base64 of little-endian uint16 values. */
export function encodeLut(lut: CubeLut, name: string): GradeLut {
	const bytes = new Uint8Array(lut.data.length * 2);
	for (let i = 0; i < lut.data.length; i++) {
		const v = Math.round(clamp(lut.data[i]) * 65535);
		bytes[i * 2] = v & 255;
		bytes[i * 2 + 1] = v >> 8;
	}
	let binary = "";
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return { name, size: lut.size, data: btoa(binary) };
}

const decoded = new Map<string, CubeLut>();

export function decodeLut(lut: GradeLut): CubeLut | null {
	const hit = decoded.get(lut.data);
	if (hit) return hit;
	try {
		const binary = atob(lut.data);
		const count = lut.size * lut.size * lut.size * 3;
		if (binary.length < count * 2) return null;
		const data = new Float32Array(count);
		for (let i = 0; i < count; i++) {
			data[i] = (binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8)) / 65535;
		}
		const result = { size: lut.size, data };
		if (decoded.size > 8) decoded.clear();
		decoded.set(lut.data, result);
		return result;
	} catch {
		return null;
	}
}

/** Reads a .cube file picked by the user, ready to store on a clip. */
export async function importCubeFile(file: File): Promise<GradeLut> {
	const text = await file.text();
	const lut = resampleCube(parseCube(text));
	return encodeLut(lut, file.name.replace(/\.cube$/i, ""));
}

function clamp(v: number): number {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}
