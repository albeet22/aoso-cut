// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The text-to-speech model is stored small (see scripts/tts/pack_supertonic.py):
 * its large weights as 16-bit floats, or as 8-bit integers in groups of 64
 * with a 16-bit scale per group. This turns them back into the 32-bit floats
 * the model runs with.
 */

export interface PackedTensor {
	/** Byte offset in the rebuilt float32 weights. */
	o: number;
	/** Number of values. */
	n: number;
	/** How the values are stored. */
	e: "f16" | "q8";
	/** Byte offset of the values in the pack. */
	p: number;
	/** Byte offset of the per-group scales in the pack (q8 only). */
	s?: number;
}

export interface PackedModel {
	graph: string;
	graphBytes: number;
	graphSha256: string;
	bin: string;
	binBytes: number;
	chunks: Array<{ file: string; bytes: number; sha256: string }>;
	tensors: PackedTensor[];
}

export interface VoiceEntry {
	id: string;
	style_ttl: { dims: number[]; offset: number; count: number };
	style_dp: { dims: number[]; offset: number; count: number };
}

export interface PackManifest {
	format: number;
	source: string;
	license: string;
	models: Record<"duration_predictor" | "text_encoder" | "vector_estimator" | "vocoder", PackedModel>;
	voices: { file: string; bytes: number; sha256: string; voices: VoiceEntry[] };
}

export const GROUP = 64;

/** IEEE 754 half precision to a number. */
export function halfToFloat(h: number): number {
	const sign = h & 0x8000 ? -1 : 1;
	const exponent = (h >> 10) & 0x1f;
	const fraction = h & 0x3ff;
	if (exponent === 0) return sign * 2 ** -14 * (fraction / 1024);
	if (exponent === 0x1f) return fraction ? Number.NaN : sign * Number.POSITIVE_INFINITY;
	return sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
}

let halfTable: Float32Array | null = null;
/** All 65536 half values, worked out once. */
function halves(): Float32Array {
	if (!halfTable) {
		halfTable = new Float32Array(65536);
		for (let i = 0; i < 65536; i++) halfTable[i] = halfToFloat(i);
	}
	return halfTable;
}

/** Joins the downloaded parts of one pack. */
export function joinChunks(chunks: Uint8Array[]): Uint8Array {
	if (chunks.length === 1) return chunks[0];
	const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
	const out = new Uint8Array(total);
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.byteLength;
	}
	return out;
}

/** Rebuilds the float32 weights file a graph reads from. */
export function unpackWeights(model: Pick<PackedModel, "binBytes" | "tensors">, pack: Uint8Array): Uint8Array {
	const out = new Uint8Array(model.binBytes);
	const weights = new Float32Array(out.buffer, 0, model.binBytes >> 2);
	const table = halves();
	const view = new DataView(pack.buffer, pack.byteOffset, pack.byteLength);
	for (const t of model.tensors) {
		const start = t.o >> 2;
		if (t.e === "f16") {
			for (let i = 0; i < t.n; i++) weights[start + i] = table[view.getUint16(t.p + i * 2, true)];
		} else {
			const scales = t.s ?? 0;
			for (let g = 0; g * GROUP < t.n; g++) {
				const scale = table[view.getUint16(scales + g * 2, true)];
				const end = Math.min(t.n, (g + 1) * GROUP);
				for (let i = g * GROUP; i < end; i++) weights[start + i] = view.getInt8(t.p + i) * scale;
			}
		}
	}
	return out;
}

/** One voice's two style tensors, read from voices.bin. */
export function readVoice(entry: VoiceEntry, data: Uint8Array): { ttl: Float32Array; dp: Float32Array } {
	const read = (part: VoiceEntry["style_ttl"]) => {
		const copy = data.slice(part.offset, part.offset + part.count * 4);
		return new Float32Array(copy.buffer, 0, part.count);
	};
	return { ttl: read(entry.style_ttl), dp: read(entry.style_dp) };
}

/** SHA-256 of some bytes, as hex. */
export async function sha256(bytes: Uint8Array): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Speech that is silent, endless noise or not numbers means the graphics card got it wrong. */
export function soundsRight(audio: Float32Array): boolean {
	if (audio.length === 0) return true;
	let sum = 0;
	for (let i = 0; i < audio.length; i++) {
		const v = audio[i];
		if (!Number.isFinite(v)) return false;
		sum += v * v;
	}
	const rms = Math.sqrt(sum / audio.length);
	return rms > 0.003 && rms < 0.5;
}
