// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Voice effects for audio and video clips. Each effect renders a clip's
 * (already trimmed and retimed) sound offline, so the preview and the export
 * play exactly the same result. The output keeps the input's length.
 */
import { PitchShifter } from "soundtouchjs";

export type VoiceEffectType =
	| "chipmunk"
	| "deep"
	| "robot"
	| "echo"
	| "cave"
	| "radio"
	| "megaphone"
	| "denoise";

export interface VoiceEffect {
	type: VoiceEffectType;
	/** 0..1 */
	amount: number;
}

export interface VoiceEffectPreset {
	type: VoiceEffectType;
	name: string;
	hint: string;
}

export const VOICE_EFFECT_PRESETS: VoiceEffectPreset[] = [
	{ type: "chipmunk", name: "Chipmunk", hint: "Higher voice" },
	{ type: "deep", name: "Deep", hint: "Lower voice" },
	{ type: "robot", name: "Robot", hint: "Metallic" },
	{ type: "echo", name: "Echo", hint: "Repeats" },
	{ type: "cave", name: "Big room", hint: "Reverb" },
	{ type: "radio", name: "Radio", hint: "Phone / walkie" },
	{ type: "megaphone", name: "Megaphone", hint: "Loud and rough" },
	{ type: "denoise", name: "Reduce noise", hint: "Cleaner voice" },
];

export const DEFAULT_VOICE_AMOUNT = 0.6;

export function hasVoiceEffect(effect: VoiceEffect | undefined | null): effect is VoiceEffect {
	return Boolean(effect && effect.amount > 0.001 && VOICE_EFFECT_PRESETS.some((p) => p.type === effect.type));
}

export function voiceEffectKey(effect: VoiceEffect | undefined | null): string {
	return hasVoiceEffect(effect) ? `${effect.type}:${effect.amount.toFixed(3)}` : "none";
}

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/** Semitone shift for the pitch effects. Exported for tests. */
export function pitchSemitones(effect: VoiceEffect): number {
	const amount = clamp01(effect.amount);
	if (effect.type === "chipmunk") return 3 + amount * 7;
	if (effect.type === "deep") return -(2 + amount * 6);
	return 0;
}

function copyBuffer(context: BaseAudioContext, source: AudioBuffer): AudioBuffer {
	const out = context.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
	for (let c = 0; c < source.numberOfChannels; c++) {
		out.copyToChannel(source.getChannelData(c), c);
	}
	return out;
}

function distortionCurve(drive: number): Float32Array<ArrayBuffer> {
	const samples = 2048;
	const curve = new Float32Array(samples);
	const k = drive * 60;
	for (let i = 0; i < samples; i++) {
		const x = (i * 2) / samples - 1;
		curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
	}
	return curve;
}

function impulseResponse(context: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
	const length = Math.max(1, Math.floor(context.sampleRate * seconds));
	const impulse = context.createBuffer(2, length, context.sampleRate);
	let seed = 12345;
	const random = () => {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 4294967296;
	};
	for (let c = 0; c < 2; c++) {
		const data = impulse.getChannelData(c);
		for (let i = 0; i < length; i++) {
			data[i] = (random() * 2 - 1) * (1 - i / length) ** decay;
		}
	}
	return impulse;
}

/**
 * Noise gate: frames much quieter than the speech are turned down smoothly.
 * Works in place on the channel data. Exported for tests.
 */
export function gateNoise(channels: Float32Array[], sampleRate: number, amount: number): void {
	const frame = Math.max(64, Math.round(sampleRate * 0.02));
	const length = channels[0]?.length ?? 0;
	const frames = Math.ceil(length / frame);
	if (frames === 0) return;
	const levels = new Float32Array(frames);
	for (let f = 0; f < frames; f++) {
		let sum = 0;
		let count = 0;
		for (const data of channels) {
			for (let i = f * frame; i < Math.min(length, (f + 1) * frame); i++) {
				sum += data[i] * data[i];
				count++;
			}
		}
		levels[f] = Math.sqrt(sum / Math.max(1, count));
	}
	const sorted = Array.from(levels).sort((a, b) => a - b);
	const noiseFloor = sorted[Math.floor(sorted.length * 0.15)] ?? 0;
	const threshold = noiseFloor * (1.8 + amount * 2.5) + 1e-5;
	const floorGain = 1 - 0.9 * amount;

	// Start at the first frame's level so a noisy opening isn't left untouched.
	let gain = levels[0] > threshold ? 1 : floorGain;
	const attack = 1 - Math.exp(-1 / (sampleRate * 0.005));
	const release = 1 - Math.exp(-1 / (sampleRate * 0.08));
	for (let i = 0; i < length; i++) {
		const target = levels[Math.floor(i / frame)] > threshold ? 1 : floorGain;
		gain += (target - gain) * (target > gain ? attack : release);
		for (const data of channels) data[i] *= gain;
	}
}

async function renderGraph(
	input: AudioBuffer,
	build: (context: OfflineAudioContext, source: AudioBufferSourceNode) => AudioNode,
): Promise<AudioBuffer> {
	const context = new OfflineAudioContext(input.numberOfChannels, input.length, input.sampleRate);
	const source = context.createBufferSource();
	source.buffer = copyBuffer(context, input);
	const out = build(context, source);
	out.connect(context.destination);
	source.start(0);
	return context.startRendering();
}

async function shiftPitch(input: AudioBuffer, semitones: number): Promise<AudioBuffer> {
	const context = new OfflineAudioContext(input.numberOfChannels, input.length, input.sampleRate);
	const shifter = new PitchShifter(context, input, 4096);
	shifter.tempo = 1;
	shifter.pitchSemitones = semitones;
	shifter.connect(context.destination);
	return context.startRendering();
}

/** Returns a new buffer with `effect` applied; the input is not changed. */
export async function applyVoiceEffect({
	buffer,
	effect,
}: {
	buffer: AudioBuffer;
	effect: VoiceEffect | undefined | null;
}): Promise<AudioBuffer> {
	if (!hasVoiceEffect(effect) || typeof OfflineAudioContext === "undefined") {
		return buffer;
	}
	const amount = clamp01(effect.amount);

	switch (effect.type) {
		case "chipmunk":
		case "deep":
			return shiftPitch(buffer, pitchSemitones(effect));

		case "robot":
			return renderGraph(buffer, (context, source) => {
				const carrier = context.createOscillator();
				carrier.frequency.value = 40 + amount * 60;
				const ring = context.createGain();
				ring.gain.value = 0;
				carrier.connect(ring.gain);
				const dry = context.createGain();
				dry.gain.value = 1 - amount * 0.7;
				const out = context.createGain();
				source.connect(ring).connect(out);
				source.connect(dry).connect(out);
				carrier.start(0);
				return out;
			});

		case "echo":
			return renderGraph(buffer, (context, source) => {
				const delay = context.createDelay(2);
				delay.delayTime.value = 0.18 + amount * 0.2;
				const feedback = context.createGain();
				feedback.gain.value = 0.25 + amount * 0.35;
				const wet = context.createGain();
				wet.gain.value = 0.35 + amount * 0.35;
				const out = context.createGain();
				source.connect(out);
				source.connect(delay);
				delay.connect(feedback).connect(delay);
				delay.connect(wet).connect(out);
				return out;
			});

		case "cave":
			return renderGraph(buffer, (context, source) => {
				const convolver = context.createConvolver();
				convolver.buffer = impulseResponse(context, 1.2 + amount * 2.3, 2.5);
				const wet = context.createGain();
				wet.gain.value = 0.25 + amount * 0.45;
				const dry = context.createGain();
				dry.gain.value = 1 - amount * 0.35;
				const out = context.createGain();
				source.connect(dry).connect(out);
				source.connect(convolver).connect(wet).connect(out);
				return out;
			});

		case "radio":
		case "megaphone": {
			const isMegaphone = effect.type === "megaphone";
			return renderGraph(buffer, (context, source) => {
				const low = context.createBiquadFilter();
				low.type = "highpass";
				low.frequency.value = isMegaphone ? 700 : 450;
				const high = context.createBiquadFilter();
				high.type = "lowpass";
				high.frequency.value = isMegaphone ? 2600 : 3200;
				const shaper = context.createWaveShaper();
				shaper.curve = distortionCurve((isMegaphone ? 0.35 : 0.08) + amount * 0.4);
				shaper.oversample = "2x";
				const level = context.createGain();
				level.gain.value = isMegaphone ? 0.7 : 0.9;
				const mix = context.createGain();
				const dry = context.createGain();
				dry.gain.value = 1 - amount;
				source.connect(low).connect(high).connect(shaper).connect(level);
				const wet = context.createGain();
				wet.gain.value = amount;
				level.connect(wet).connect(mix);
				source.connect(dry).connect(mix);
				return mix;
			});
		}

		case "denoise": {
			const filtered = await renderGraph(buffer, (context, source) => {
				const rumble = context.createBiquadFilter();
				rumble.type = "highpass";
				rumble.frequency.value = 80 + amount * 60;
				const hiss = context.createBiquadFilter();
				hiss.type = "lowpass";
				hiss.frequency.value = 12000 - amount * 4000;
				return source.connect(rumble).connect(hiss);
			});
			const channels = Array.from({ length: filtered.numberOfChannels }, (_, c) =>
				filtered.getChannelData(c),
			);
			gateNoise(channels, filtered.sampleRate, amount);
			return filtered;
		}
	}
}
