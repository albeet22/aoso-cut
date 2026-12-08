// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Minimal animated GIF (GIF89a) encoder: per-frame 256-colour palette by
 * median cut, LZW compression, looping forever.
 */

/** Median-cut palette of up to 256 colours from RGBA pixels. Exported for tests. */
export function buildPalette(rgba: Uint8ClampedArray, maxColors = 256): Uint8Array {
	// Sample at most ~20k pixels for speed.
	const pixelCount = rgba.length / 4;
	const stride = Math.max(1, Math.floor(pixelCount / 20000));
	const samples: number[] = [];
	for (let i = 0; i < pixelCount; i += stride) {
		const o = i * 4;
		samples.push((rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2]);
	}
	type Box = number[];
	const boxes: Box[] = [samples];
	const channel = (color: number, c: number) => (color >> (16 - c * 8)) & 255;
	const rangeOf = (box: Box) => {
		let best = 0;
		let bestRange = -1;
		for (let c = 0; c < 3; c++) {
			let min = 255;
			let max = 0;
			for (const color of box) {
				const v = channel(color, c);
				if (v < min) min = v;
				if (v > max) max = v;
			}
			if (max - min > bestRange) {
				bestRange = max - min;
				best = c;
			}
		}
		return { channel: best, range: bestRange };
	};
	while (boxes.length < maxColors) {
		let pick = -1;
		let pickRange = 0;
		for (let i = 0; i < boxes.length; i++) {
			if (boxes[i].length < 2) continue;
			const { range } = rangeOf(boxes[i]);
			const score = range * Math.log2(boxes[i].length + 1);
			if (score > pickRange) {
				pickRange = score;
				pick = i;
			}
		}
		if (pick === -1) break;
		const box = boxes[pick];
		const { channel: c } = rangeOf(box);
		box.sort((a, b) => channel(a, c) - channel(b, c));
		const mid = box.length >> 1;
		boxes.splice(pick, 1, box.slice(0, mid), box.slice(mid));
	}
	const palette = new Uint8Array(256 * 3);
	boxes.forEach((box, i) => {
		let r = 0;
		let g = 0;
		let b = 0;
		for (const color of box) {
			r += (color >> 16) & 255;
			g += (color >> 8) & 255;
			b += color & 255;
		}
		const n = Math.max(1, box.length);
		palette[i * 3] = Math.round(r / n);
		palette[i * 3 + 1] = Math.round(g / n);
		palette[i * 3 + 2] = Math.round(b / n);
	});
	return palette;
}

/** Palette index for every pixel (nearest colour, cached per 15-bit colour). */
export function mapToPalette(rgba: Uint8ClampedArray, palette: Uint8Array): Uint8Array {
	const cache = new Int16Array(32768).fill(-1);
	const out = new Uint8Array(rgba.length / 4);
	for (let i = 0, o = 0; o < rgba.length; i++, o += 4) {
		const key = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3);
		let index = cache[key];
		if (index === -1) {
			let best = 0;
			let bestDistance = Infinity;
			for (let p = 0; p < 256; p++) {
				const dr = palette[p * 3] - rgba[o];
				const dg = palette[p * 3 + 1] - rgba[o + 1];
				const db = palette[p * 3 + 2] - rgba[o + 2];
				const distance = dr * dr * 2 + dg * dg * 4 + db * db * 3;
				if (distance < bestDistance) {
					bestDistance = distance;
					best = p;
				}
			}
			index = best;
			cache[key] = index;
		}
		out[i] = index;
	}
	return out;
}

/** GIF LZW compression of 8-bit indices. Exported for tests. */
export function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
	const clear = 1 << minCodeSize;
	const end = clear + 1;
	const out: number[] = [];
	let bitBuffer = 0;
	let bitCount = 0;
	let codeSize = minCodeSize + 1;
	const write = (code: number) => {
		bitBuffer |= code << bitCount;
		bitCount += codeSize;
		while (bitCount >= 8) {
			out.push(bitBuffer & 255);
			bitBuffer >>>= 8;
			bitCount -= 8;
		}
	};
	let dict = new Map<number, number>();
	let next = end + 1;
	write(clear);
	if (indices.length === 0) {
		write(end);
		if (bitCount > 0) out.push(bitBuffer & 255);
		return new Uint8Array(out);
	}
	let prefix = indices[0];
	for (let i = 1; i < indices.length; i++) {
		const k = indices[i];
		const key = (prefix << 8) | k;
		const found = dict.get(key);
		if (found !== undefined) {
			prefix = found;
			continue;
		}
		write(prefix);
		if (next < 4096) {
			dict.set(key, next++);
			if (next > 1 << codeSize && codeSize < 12) codeSize++;
		} else {
			write(clear);
			dict = new Map();
			next = end + 1;
			codeSize = minCodeSize + 1;
		}
		prefix = k;
	}
	write(prefix);
	write(end);
	if (bitCount > 0) out.push(bitBuffer & 255);
	return new Uint8Array(out);
}

export class GifEncoder {
	private chunks: Uint8Array[] = [];

	constructor(
		private readonly width: number,
		private readonly height: number,
	) {
		const header = new Uint8Array(13 + 19);
		const view = new DataView(header.buffer);
		header.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // GIF89a
		view.setUint16(6, width, true);
		view.setUint16(8, height, true);
		header[10] = 0x00; // no global colour table
		header[11] = 0;
		header[12] = 0;
		// NETSCAPE2.0 looping extension: loop forever.
		header.set([0x21, 0xff, 0x0b, ...new TextEncoder().encode("NETSCAPE2.0"), 0x03, 0x01, 0x00, 0x00, 0x00], 13);
		this.chunks.push(header);
	}

	/** Adds one frame of RGBA pixels shown for `delayMs`. */
	addFrame(rgba: Uint8ClampedArray, delayMs: number): void {
		const palette = buildPalette(rgba);
		const indices = mapToPalette(rgba, palette);
		const delay = Math.max(2, Math.round(delayMs / 10));
		const control = new Uint8Array([0x21, 0xf9, 0x04, 0x04, delay & 255, delay >> 8, 0x00, 0x00]);
		const descriptor = new Uint8Array(10);
		const view = new DataView(descriptor.buffer);
		descriptor[0] = 0x2c;
		view.setUint16(1, 0, true);
		view.setUint16(3, 0, true);
		view.setUint16(5, this.width, true);
		view.setUint16(7, this.height, true);
		descriptor[9] = 0x80 | 0x07; // local colour table, 256 entries
		const data = lzwEncode(indices, 8);
		const blocks: number[] = [8];
		for (let i = 0; i < data.length; i += 255) {
			const size = Math.min(255, data.length - i);
			blocks.push(size, ...data.subarray(i, i + size));
		}
		blocks.push(0);
		this.chunks.push(control, descriptor, palette, new Uint8Array(blocks));
	}

	finish(): Blob {
		this.chunks.push(new Uint8Array([0x3b]));
		return new Blob(this.chunks as BlobPart[], { type: "image/gif" });
	}
}
