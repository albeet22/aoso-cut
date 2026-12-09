// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Loudness in LUFS (ITU-R BS.1770 style) from K-weighted channel power
 * readings: momentary (last 0.4 s), short-term (last 3 s) and integrated
 * (gated, since the last reset).
 */

export function powerToLufs(power: number): number {
	return power > 0 ? -0.691 + 10 * Math.log10(power) : Number.NEGATIVE_INFINITY;
}

export class LoudnessMeter {
	private readings: Array<{ at: number; power: number }> = [];
	private blocks: number[] = [];
	private lastBlock = Number.NEGATIVE_INFINITY;

	reset(): void {
		this.readings = [];
		this.blocks = [];
		this.lastBlock = Number.NEGATIVE_INFINITY;
	}

	/** One reading: summed mean-square power of the K-weighted channels at time `at` (seconds). */
	push(at: number, power: number): void {
		this.readings.push({ at, power });
		while (this.readings.length > 0 && this.readings[0].at < at - 3.05) this.readings.shift();
		// A gating block every 100 ms (overlapping 400 ms windows).
		if (at - this.lastBlock >= 0.1) {
			this.lastBlock = at;
			const m = this.windowPower(at, 0.4);
			if (m > 0) this.blocks.push(m);
		}
	}

	private windowPower(now: number, seconds: number): number {
		let sum = 0;
		let n = 0;
		for (const r of this.readings) {
			if (r.at >= now - seconds) {
				sum += r.power;
				n++;
			}
		}
		return n > 0 ? sum / n : 0;
	}

	momentary(now: number): number {
		return powerToLufs(this.windowPower(now, 0.4));
	}

	shortTerm(now: number): number {
		return powerToLufs(this.windowPower(now, 3));
	}

	integrated(): number {
		const absolute = this.blocks.filter((p) => powerToLufs(p) > -70);
		if (absolute.length === 0) return Number.NEGATIVE_INFINITY;
		const mean = absolute.reduce((a, b) => a + b, 0) / absolute.length;
		const gate = powerToLufs(mean) - 10;
		const kept = absolute.filter((p) => powerToLufs(p) > gate);
		return powerToLufs(kept.reduce((a, b) => a + b, 0) / kept.length);
	}
}
