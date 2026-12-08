// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { describe, expect, mock, test } from "bun:test";

mock.module("soundtouchjs", () => ({ PitchShifter: class {} }));
const { gateNoise, hasVoiceEffect, pitchSemitones, voiceEffectKey } = await import(
	"@/audio-effects/voice-effects"
);
const { encodeWav } = await import("@/audio-effects/voiceover");

describe("voice effects", () => {
	test("chipmunk goes up and deep goes down, more with strength", () => {
		expect(pitchSemitones({ type: "chipmunk", amount: 0 })).toBeGreaterThan(0);
		expect(pitchSemitones({ type: "chipmunk", amount: 1 })).toBeGreaterThan(
			pitchSemitones({ type: "chipmunk", amount: 0.2 }),
		);
		expect(pitchSemitones({ type: "deep", amount: 1 })).toBeLessThan(
			pitchSemitones({ type: "deep", amount: 0.2 }),
		);
	});

	test("zero strength or unknown effects count as no effect", () => {
		expect(hasVoiceEffect({ type: "echo", amount: 0 })).toBe(false);
		expect(hasVoiceEffect({ type: "nope" as never, amount: 1 })).toBe(false);
		expect(voiceEffectKey(undefined)).toBe("none");
		expect(voiceEffectKey({ type: "echo", amount: 0.5 })).toBe("echo:0.500");
	});

	test("noise reduction quietens hiss but keeps speech", () => {
		const rate = 8000;
		const data = new Float32Array(rate * 2);
		let seed = 1;
		for (let i = 0; i < data.length; i++) {
			seed = (seed * 1103515245 + 12345) & 0x7fffffff;
			const hiss = ((seed / 0x7fffffff) * 2 - 1) * 0.01;
			const speech = i > rate * 0.5 && i < rate * 1.5 ? Math.sin(i / 3) * 0.5 : 0;
			data[i] = hiss + speech;
		}
		const rms = (from: number, to: number) => {
			let sum = 0;
			for (let i = from; i < to; i++) sum += data[i] * data[i];
			return Math.sqrt(sum / (to - from));
		};
		const hissBefore = rms(0, rate * 0.4);
		const speechBefore = rms(rate * 0.7, rate * 1.3);
		gateNoise([data], rate, 1);
		expect(rms(0, rate * 0.4)).toBeLessThan(hissBefore * 0.3);
		expect(rms(rate * 0.7, rate * 1.3)).toBeGreaterThan(speechBefore * 0.95);
	});

	test("WAV header describes the samples", async () => {
		const wav = encodeWav([new Float32Array([0, 0.5, -0.5, 1])], 48000);
		const view = new DataView(await wav.arrayBuffer());
		expect(new TextDecoder().decode(new Uint8Array(await wav.slice(0, 4).arrayBuffer()))).toBe("RIFF");
		expect(view.getUint32(24, true)).toBe(48000);
		expect(view.getUint16(22, true)).toBe(1);
		expect(view.getUint32(40, true)).toBe(8);
		expect(view.getInt16(44 + 6, true)).toBe(0x7fff);
	});
});
