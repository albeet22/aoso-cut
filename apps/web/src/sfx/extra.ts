// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The third sound set: more families of synthesised sounds (instrument
 * notes, cartoon sounds, interface sounds, impacts, ambiences, stingers and
 * game jingles). Nothing is sampled from recordings. Ids start with "x-".
 */
import type { MoreSfx } from "./more";
import { buffer, declick, env, filter, makeRandom, noise, normalize, pan, room, SFX_RATE, sweepFilter, tone, type Wave } from "./synth";

const done = (channels: Float32Array[]) => normalize(declick(channels));
const st = (data: Float32Array) => pan(data, () => 0);
const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12);

function mix(out: Float32Array, src: Float32Array, at = 0, gain = 1) {
	const from = Math.round(at * SFX_RATE);
	for (let i = 0; i < src.length && from + i < out.length; i++) out[from + i] += src[i] * gain;
}

/** Random numbers from 0 to 1 (makeRandom gives -1 to 1). */
function unit(seed: number): () => number {
	const r = makeRandom(seed);
	return () => (r() + 1) / 2;
}

const out: MoreSfx[] = [];
const add = (def: MoreSfx) => out.push({ ...def, id: `x-${def.id}` });

// ------------------------------------------------------------------ instruments
type Instrument = { id: string; name: string; ar: string; voice: (o: Float32Array, f: number, at: number, len: number) => void; ring: number };
const INSTRUMENTS: Instrument[] = [
	{ id: "pluck", name: "Pluck", ar: "نقر", ring: 0.9, voice: (o, f, at, len) => {
		tone(o, { start: at, seconds: len, freq: f, gain: env.attackDecay(0.005, 7), wave: "triangle" });
		tone(o, { start: at, seconds: len * 0.4, freq: f * 2, gain: (t) => 0.3 * Math.exp(-t * 12) });
	} },
	{ id: "bell", name: "Bell", ar: "جرس", ring: 1.6, voice: (o, f, at, len) => {
		tone(o, { start: at, seconds: len, freq: f, gain: env.attackDecay(0.003, 4) });
		tone(o, { start: at, seconds: len * 0.7, freq: f * 2.76, gain: (t) => 0.35 * Math.exp(-t * 7) });
		tone(o, { start: at, seconds: len * 0.5, freq: f * 5.4, gain: (t) => 0.15 * Math.exp(-t * 10) });
	} },
	{ id: "marimba", name: "Marimba", ar: "ماريمبا", ring: 0.7, voice: (o, f, at, len) => {
		tone(o, { start: at, seconds: len, freq: f, gain: env.attackDecay(0.004, 9) });
		tone(o, { start: at, seconds: len * 0.3, freq: f * 4, gain: (t) => 0.25 * Math.exp(-t * 20) });
	} },
	{ id: "organ", name: "Organ", ar: "أورغ", ring: 0.9, voice: (o, f, at, len) => {
		for (const [m, g] of [[1, 0.6], [2, 0.3], [3, 0.15], [4, 0.1]] as const) tone(o, { start: at, seconds: len, freq: f * m, gain: (t) => g * Math.min(1, t * 20) * (t > 0.85 ? (1 - t) / 0.15 : 1) });
	} },
	{ id: "lead", name: "Synth", ar: "سينث", ring: 0.6, voice: (o, f, at, len) => {
		tone(o, { start: at, seconds: len, freq: (t) => f * (1 + 0.004 * Math.sin(t * 40)), gain: env.attackDecay(0.02, 3), wave: "saw" });
		tone(o, { start: at, seconds: len, freq: f * 1.005, gain: (t) => 0.5 * Math.exp(-t * 3), wave: "square" });
	} },
];
// C major from C4 to C6.
const SCALE = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const NAMES = ["C", "D", "E", "F", "G", "A", "B"];
for (const ins of INSTRUMENTS) {
	for (const n of SCALE) {
		const octave = Math.floor(n / 12) - 1;
		const name = NAMES[[0, 2, 4, 5, 7, 9, 11].indexOf(n % 12)];
		add({
			id: `note-${ins.id}-${n}`,
			name: `${ins.name} note ${name}${octave}`,
			category: "musical",
			keywords: ["note", ins.name.toLowerCase(), name, ins.ar, "نوتة"],
			render: () => {
				const o = buffer(ins.ring + 0.1);
				ins.voice(o, NOTE(n), 0, ins.ring);
				if (ins.id === "lead") filter(o, "lowpass", 4000);
				return done(st(room(o, 0.15)));
			},
		});
	}
}
// Two-note and three-note chimes for "done", "message" and so on.
const CHIMES: Array<[string, string, number[]]> = [
	["up-fifth", "Chime up", [72, 79]], ["up-third", "Chime soft up", [72, 76]], ["down", "Chime down", [79, 72]],
	["triad", "Chime triad", [72, 76, 79]], ["triad-minor", "Chime minor", [72, 75, 79]], ["octave", "Chime octave", [72, 84]],
	["sparkle", "Chime sparkle", [84, 88, 91, 96]], ["question", "Chime question", [72, 74, 79]],
];
for (const [id, name, notes] of CHIMES) {
	for (const ins of INSTRUMENTS.slice(0, 3)) {
		add({
			id: `chime-${id}-${ins.id}`,
			name: `${name} (${ins.name.toLowerCase()})`,
			category: "ui",
			keywords: ["chime", "notification", "done", "message", ins.name.toLowerCase(), "تنبيه"],
			render: () => {
				const step = 0.11;
				const o = buffer(step * notes.length + ins.ring);
				notes.forEach((n, i) => ins.voice(o, NOTE(n), i * step, ins.ring));
				return done(st(room(o, 0.2)));
			},
		});
	}
}
// Phone keypad tones (two sine waves each).
const DTMF: Record<string, [number, number]> = {
	"1": [697, 1209], "2": [697, 1336], "3": [697, 1477], "4": [770, 1209], "5": [770, 1336], "6": [770, 1477],
	"7": [852, 1209], "8": [852, 1336], "9": [852, 1477], "0": [941, 1336], star: [941, 1209], hash: [941, 1477],
};
for (const [key, [lo, hi]] of Object.entries(DTMF)) {
	const label = key === "star" ? "*" : key === "hash" ? "#" : key;
	add({
		id: `keypad-${key}`,
		name: `Phone key ${label}`,
		category: "everyday",
		keywords: ["phone", "keypad", "dial", "beep", label, "هاتف"],
		render: () => {
			const o = buffer(0.25);
			tone(o, { seconds: 0.22, freq: lo, gain: (t) => 0.4 * Math.min(1, t * 30) * (t > 0.9 ? (1 - t) * 10 : 1) });
			tone(o, { seconds: 0.22, freq: hi, gain: (t) => 0.4 * Math.min(1, t * 30) * (t > 0.9 ? (1 - t) * 10 : 1) });
			return done(st(o));
		},
	});
}

// ------------------------------------------------------------------ cartoon
for (const [dir, label] of [["up", "up"], ["down", "down"]] as const) {
	for (const len of [0.5, 1, 1.6]) {
		add({
			id: `slide-whistle-${dir}-${len}`,
			name: `Slide whistle ${label} ${len}s`,
			category: "funny",
			keywords: ["slide whistle", "cartoon", dir, "funny", "صفارة"],
			render: () => {
				const o = buffer(len + 0.05);
				const [a, b] = dir === "up" ? [500, 1800] : [1800, 450];
				tone(o, { seconds: len, freq: (t) => a * (b / a) ** t * (1 + 0.01 * Math.sin(t * 80)), gain: (t) => 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.05)) });
				return done(st(o));
			},
		});
	}
}
for (let i = 0; i < 6; i++) {
	add({
		id: `bubble-pop-${i + 1}`,
		name: `Bubble pop ${i + 1}`,
		category: "funny",
		keywords: ["bubble", "pop", "blop", "water", "فقاعة"],
		render: () => {
			const o = buffer(0.18);
			const base = 300 + i * 120;
			tone(o, { seconds: 0.12, freq: (t) => base * (1 + 2.5 * t), gain: (t) => 0.7 * Math.exp(-t * 18) });
			return done(st(o));
		},
	});
}
for (let i = 0; i < 4; i++) {
	add({
		id: `spring-${i + 1}`,
		name: `Spring ${i + 1}`,
		category: "funny",
		keywords: ["spring", "boing", "bounce", "cartoon", "نابض"],
		render: () => {
			const o = buffer(0.9);
			const base = 140 + i * 60;
			tone(o, { seconds: 0.85, freq: (t) => base * (1 + 0.6 * Math.sin(t * (40 + i * 8)) * Math.exp(-t * 3)), gain: (t) => 0.6 * Math.exp(-t * 3.5), wave: "triangle" });
			return done(st(o));
		},
	});
	add({
		id: `squeak-${i + 1}`,
		name: `Squeak ${i + 1}`,
		category: "funny",
		keywords: ["squeak", "toy", "rubber", "cute", "صرير"],
		render: () => {
			const o = buffer(0.3);
			const base = 1200 + i * 300;
			tone(o, { seconds: 0.25, freq: (t) => base * (1 + 0.3 * Math.sin(t * Math.PI)), gain: (t) => 0.5 * Math.sin(Math.PI * t), wave: "square" });
			filter(o, "lowpass", 3500);
			return done(st(o));
		},
	});
	add({
		id: `drip-${i + 1}`,
		name: `Water drip ${i + 1}`,
		category: "everyday",
		keywords: ["drip", "drop", "water", "tap", "قطرة"],
		render: () => {
			const o = buffer(0.35);
			const base = 800 + i * 250;
			tone(o, { seconds: 0.08, freq: (t) => base * (1 + 1.5 * t), gain: (t) => 0.6 * Math.exp(-t * 10) });
			return done(st(room(o, 0.3, 1.4)));
		},
	});
}
for (let i = 0; i < 3; i++) {
	add({
		id: `honk-${i + 1}`,
		name: `Clown horn ${i + 1}`,
		category: "funny",
		keywords: ["honk", "horn", "clown", "funny", "زمور"],
		render: () => {
			const o = buffer(0.45);
			const base = 330 + i * 70;
			tone(o, { seconds: 0.4, freq: (t) => base * (1 - 0.06 * t), gain: (t) => 0.6 * Math.min(1, t * 15) * Math.exp(-t * 2), wave: "saw" });
			tone(o, { seconds: 0.4, freq: (t) => base * 1.5 * (1 - 0.06 * t), gain: (t) => 0.3 * Math.min(1, t * 15) * Math.exp(-t * 2), wave: "square" });
			filter(o, "lowpass", 2200);
			return done(st(o));
		},
	});
}
for (let i = 0; i < 2; i++) {
	add({
		id: `cork-${i + 1}`,
		name: `Cork pop ${i + 1}`,
		category: "funny",
		keywords: ["cork", "pop", "bottle", "celebrate", "فلين"],
		render: () => {
			const o = buffer(0.3);
			noise(o, { seconds: 0.03, gain: (t) => 1 - t, seed: 400 + i });
			filter(o, "lowpass", 2500 + i * 800);
			tone(o, { seconds: 0.08, freq: (t) => (500 + i * 120) * (1 - 0.4 * t), gain: (t) => 0.6 * Math.exp(-t * 20) });
			return done(st(room(o, 0.25)));
		},
	});
}

// ------------------------------------------------------------------ interface
for (let i = 0; i < 10; i++) {
	add({
		id: `tap-${i + 1}`,
		name: `Tap ${i + 1}`,
		category: "ui",
		keywords: ["tap", "click", "touch", "button", "ui", "نقرة"],
		render: () => {
			const o = buffer(0.08);
			const f = 900 + i * 260;
			tone(o, { seconds: 0.04, freq: f, gain: (t) => 0.6 * Math.exp(-t * 14), wave: i % 2 ? "triangle" : "sine" });
			noise(o, { seconds: 0.006, gain: 0.2, seed: 500 + i });
			return done(st(o));
		},
	});
}
for (const [dir, a, b] of [["up", 400, 2000], ["down", 2000, 400]] as const) {
	for (let i = 0; i < 3; i++) {
		add({
			id: `sweep-${dir}-${i + 1}`,
			name: `Swipe ${dir} ${i + 1}`,
			category: "ui",
			keywords: ["swipe", "sweep", dir, "ui", "menu"],
			render: () => {
				const len = 0.12 + i * 0.08;
				const o = buffer(len);
				tone(o, { seconds: len, freq: (t) => a * (b / a) ** t, gain: (t) => 0.4 * Math.sin(Math.PI * t), wave: i === 2 ? "triangle" : "sine" });
				return done(pan(o, (t) => (dir === "up" ? -0.4 + 0.8 * t : 0.4 - 0.8 * t)));
			},
		});
	}
}
for (let i = 0; i < 4; i++) {
	add({
		id: `buzz-${i + 1}`,
		name: `Error buzz ${i + 1}`,
		category: "ui",
		keywords: ["error", "buzz", "wrong", "no", "خطأ"],
		render: () => {
			const o = buffer(0.5);
			const reps = 1 + (i % 3);
			for (let k = 0; k < reps; k++) tone(o, { start: k * 0.14, seconds: 0.11, freq: 130 + i * 20, gain: 0.5, wave: "square" });
			filter(o, "lowpass", 1500);
			return done(st(o));
		},
	});
	add({
		id: `sent-${i + 1}`,
		name: `Message sent ${i + 1}`,
		category: "ui",
		keywords: ["sent", "message", "send", "whoosh", "رسالة"],
		render: () => {
			const o = buffer(0.35);
			noise(o, { seconds: 0.3, gain: env.swell, seed: 520 + i });
			sweepFilter(o, "lowpass", (t) => 800 * (8 + i) ** t, 2);
			tone(o, { start: 0.18, seconds: 0.12, freq: 1600 + i * 200, gain: (t) => 0.3 * Math.exp(-t * 10) });
			return done(pan(o, (t) => -0.5 + t));
		},
	});
}
for (let i = 0; i < 2; i++) {
	add({
		id: `focus-${i + 1}`,
		name: `Camera focus beep ${i + 1}`,
		category: "everyday",
		keywords: ["camera", "focus", "beep", "photo", "كاميرا"],
		render: () => {
			const o = buffer(0.3);
			for (let k = 0; k < 2; k++) tone(o, { start: k * 0.11, seconds: 0.07, freq: 3200 + i * 400, gain: 0.35 });
			return done(st(o));
		},
	});
}

// ------------------------------------------------------------------ impacts
for (let i = 0; i < 6; i++) {
	add({
		id: `punch-${i + 1}`,
		name: `Punch ${i + 1}`,
		category: "impacts",
		keywords: ["punch", "hit", "fight", "smack", "لكمة"],
		render: () => {
			const o = buffer(0.4);
			tone(o, { seconds: 0.25, freq: (t) => (90 + i * 15) * (1 + 2 * Math.exp(-t * 25)), gain: env.decay(9) });
			const n = buffer(0.4);
			noise(n, { seconds: 0.12, gain: (t) => 0.8 * Math.exp(-t * 12), seed: 600 + i });
			filter(n, "lowpass", 1800 + i * 300);
			mix(o, n);
			return done(st(o));
		},
	});
	add({
		id: `boom-${i + 1}`,
		name: `Deep boom ${i + 1}`,
		category: "impacts",
		keywords: ["boom", "low", "cinematic", "impact", "بوم"],
		render: () => {
			const len = 2 + i * 0.3;
			const o = buffer(len);
			tone(o, { seconds: len, freq: (t) => (38 + i * 6) * (1 + 1.5 * Math.exp(-t * 12)), gain: env.decay(3 + i * 0.3) });
			const n = buffer(len);
			noise(n, { seconds: 0.6, gain: (t) => 0.5 * Math.exp(-t * 6), seed: 620 + i });
			filter(n, "lowpass", 500);
			mix(o, n);
			return done(st(room(o, 0.35, 1.8)));
		},
	});
	add({
		id: `ping-${i + 1}`,
		name: `Metal ping ${i + 1}`,
		category: "impacts",
		keywords: ["metal", "ping", "ting", "clang", "معدن"],
		render: () => {
			const o = buffer(1.4);
			const f = 900 + i * 230;
			for (const [m, g, k] of [[1, 0.5, 3], [2.4, 0.3, 5], [4.1, 0.2, 7], [6.3, 0.1, 9]] as const) tone(o, { seconds: 1.4, freq: f * m, gain: (t) => g * Math.exp(-t * k) });
			return done(st(room(o, 0.2)));
		},
	});
}
for (let i = 0; i < 4; i++) {
	add({
		id: `glass-ting-${i + 1}`,
		name: `Glass ting ${i + 1}`,
		category: "impacts",
		keywords: ["glass", "ting", "clink", "cheers", "زجاج"],
		render: () => {
			const o = buffer(1);
			const f = 2200 + i * 400;
			tone(o, { seconds: 1, freq: f, gain: env.decay(5) });
			tone(o, { seconds: 0.8, freq: f * 2.7, gain: (t) => 0.3 * Math.exp(-t * 8) });
			return done(st(room(o, 0.2)));
		},
	});
	add({
		id: `door-${i + 1}`,
		name: `Door slam ${i + 1}`,
		category: "everyday",
		keywords: ["door", "slam", "close", "bang", "باب"],
		render: () => {
			const o = buffer(0.9);
			tone(o, { seconds: 0.4, freq: (t) => (70 + i * 10) * (1 + Math.exp(-t * 20)), gain: env.decay(8) });
			const n = buffer(0.9);
			noise(n, { seconds: 0.25, gain: (t) => 0.7 * Math.exp(-t * 14), seed: 650 + i });
			filter(n, "lowpass", 900 + i * 200);
			mix(o, n);
			return done(st(room(o, 0.4, 1.3)));
		},
	});
}

// ------------------------------------------------------------------ ambiences (4.5 s)
function ambience(id: string, name: string, keywords: string[], make: (o: Float32Array, r: () => number) => void, seed: number) {
	add({
		id: `amb-${id}`,
		name,
		category: "nature",
		keywords: ["ambience", "background", "loop", ...keywords],
		render: () => {
			const o = buffer(4.5);
			make(o, unit(seed));
			return done(pan(o, (t) => 0.2 * Math.sin(t * 5)));
		},
	});
}
ambience("city", "City hum", ["city", "traffic", "street", "مدينة"], (o, r) => {
	noise(o, { seconds: 4.5, gain: 0.25, seed: 700 });
	filter(o, "lowpass", 400);
	for (let k = 0; k < 5; k++) tone(o, { start: r() * 3.5, seconds: 0.9, freq: 300 + r() * 200, gain: (t) => 0.05 * Math.sin(Math.PI * t), wave: "saw" });
}, 701);
ambience("room", "Quiet room", ["room tone", "silence", "office", "غرفة"], (o) => {
	noise(o, { seconds: 4.5, gain: 0.08, seed: 710 });
	filter(o, "lowpass", 900);
	tone(o, { seconds: 4.5, freq: 60, gain: 0.03 });
}, 711);
ambience("crowd", "Crowd murmur", ["crowd", "people", "chatter", "cafe", "زحام"], (o, r) => {
	for (let k = 0; k < 40; k++) {
		const at = r() * 4.2;
		const base = 160 + r() * 200;
		tone(o, { start: at, seconds: 0.25 + r() * 0.3, freq: (t) => base * (1 + 0.2 * Math.sin(t * 20 + k)), gain: (t) => 0.06 * Math.sin(Math.PI * t), wave: "saw" });
	}
	filter(o, "lowpass", 1200);
	noise(o, { seconds: 4.5, gain: 0.04, seed: 721 });
}, 720);
for (const [k, base] of [[1, 55], [2, 73], [3, 98]] as const) {
	ambience(`space-${k}`, `Space drone ${k}`, ["space", "drone", "sci-fi", "deep", "فضاء"], (o) => {
		for (const m of [1, 1.5, 2.01]) tone(o, { seconds: 4.5, freq: (t) => base * m * (1 + 0.003 * Math.sin(t * 9)), gain: (t) => 0.2 * Math.sin(Math.PI * t) ** 0.5 / m, wave: m === 1 ? "saw" : "sine" });
		filter(o, "lowpass", 700);
	}, 730 + k);
}
ambience("underwater", "Underwater", ["underwater", "sea", "bubbles", "deep", "تحت الماء"], (o, r) => {
	noise(o, { seconds: 4.5, gain: 0.3, seed: 740 });
	filter(o, "lowpass", 300);
	for (let k = 0; k < 25; k++) tone(o, { start: r() * 4.3, seconds: 0.06, freq: (t) => (400 + r() * 500) * (1 + 2 * t), gain: (t) => 0.15 * Math.exp(-t * 10) });
}, 741);
ambience("heartbeat-fast", "Fast heartbeat", ["heartbeat", "tension", "fast", "scared", "قلب"], (o) => {
	for (let k = 0; k < 11; k++) {
		const at = k * 0.4;
		tone(o, { start: at, seconds: 0.12, freq: 55, gain: env.decay(12) });
		tone(o, { start: at + 0.14, seconds: 0.1, freq: 50, gain: (t) => 0.7 * Math.exp(-t * 14) });
	}
}, 750);
ambience("wind-chimes", "Wind chimes", ["chimes", "wind", "garden", "calm", "أجراس"], (o, r) => {
	const notes = [72, 74, 76, 79, 81, 84];
	for (let k = 0; k < 14; k++) {
		const n = notes[Math.floor(r() * notes.length)];
		tone(o, { start: r() * 4, seconds: 1.4, freq: NOTE(n), gain: (t) => 0.2 * Math.exp(-t * 4) });
		tone(o, { start: r() * 4, seconds: 1, freq: NOTE(n) * 2.76, gain: (t) => 0.05 * Math.exp(-t * 6) });
	}
}, 760);
ambience("clock-room", "Clock room", ["clock", "tick", "room", "waiting", "ساعة"], (o) => {
	noise(o, { seconds: 4.5, gain: 0.04, seed: 770 });
	filter(o, "lowpass", 800);
	for (let k = 0; k < 9; k++) tone(o, { start: k * 0.5, seconds: 0.02, freq: k % 2 ? 2400 : 2000, gain: 0.5 });
}, 771);
ambience("arcade", "Arcade", ["arcade", "games", "retro", "beeps", "ألعاب"], (o, r) => {
	for (let k = 0; k < 30; k++) tone(o, { start: r() * 4.3, seconds: 0.08 + r() * 0.1, freq: 300 + r() * 1200, gain: 0.08, wave: "square" });
	filter(o, "lowpass", 3000);
}, 780);

// ------------------------------------------------------------------ stingers
for (let i = 0; i < 4; i++) {
	add({
		id: `fill-${i + 1}`,
		name: `Drum fill ${i + 1}`,
		category: "drums",
		keywords: ["drum fill", "fill", "drums", "transition", "طبول"],
		render: () => {
			const o = buffer(1.4);
			const hits = 6 + i * 2;
			const step = 1 / hits;
			for (let k = 0; k < hits; k++) {
				const f = 220 - k * (120 / hits) + (i % 2) * 30;
				tone(o, { start: k * step, seconds: 0.25, freq: (t) => f * (1 + 0.5 * Math.exp(-t * 20)), gain: (t) => 0.6 * Math.exp(-t * 10) });
				noise(o, { start: k * step, seconds: 0.08, gain: (t) => 0.2 * Math.exp(-t * 20), seed: 800 + k + i * 10 });
			}
			noise(o, { start: 1, seconds: 0.4, gain: (t) => 0.5 * Math.exp(-t * 4), seed: 820 + i });
			tone(o, { start: 1, seconds: 0.4, freq: (t) => 55 * (1 + Math.exp(-t * 20)), gain: env.decay(6) });
			return done(st(room(o, 0.2)));
		},
	});
}
for (let i = 0; i < 3; i++) {
	add({
		id: `cymbal-swell-${i + 1}`,
		name: `Cymbal swell ${i + 1}`,
		category: "musical",
		keywords: ["cymbal", "swell", "reverse", "build", "rise"],
		render: () => {
			const len = 1.5 + i;
			const o = buffer(len);
			noise(o, { seconds: len, gain: (t) => t ** 2.5, seed: 840 + i });
			filter(o, "highpass", 4000 - i * 800);
			return done(pan(o, (t) => 0.3 * Math.sin(t * 6)));
		},
	});
}
for (let i = 0; i < 2; i++) {
	add({
		id: `gong-${i + 1}`,
		name: `Gong ${i + 1}`,
		category: "musical",
		keywords: ["gong", "asian", "big", "reveal", "جونغ"],
		render: () => {
			const o = buffer(4);
			const f = 90 + i * 30;
			for (const [m, g, k] of [[1, 0.5, 1.2], [1.47, 0.3, 1.6], [2.09, 0.25, 2], [2.98, 0.15, 2.6], [4.1, 0.1, 3]] as const) tone(o, { seconds: 4, freq: (t) => f * m * (1 + 0.01 * Math.sin(t * 6)), gain: (t) => g * Math.min(1, t * 40) * Math.exp(-t * k) });
			return done(st(room(o, 0.3, 1.6)));
		},
	});
}
for (let i = 0; i < 3; i++) {
	add({
		id: `tension-${i + 1}`,
		name: `Tension strings ${i + 1}`,
		category: "musical",
		keywords: ["tension", "strings", "tremolo", "suspense", "horror", "توتر"],
		render: () => {
			const o = buffer(3);
			const base = [110, 98, 123][i];
			for (const m of [1, 1.06, 1.5]) tone(o, { seconds: 3, freq: base * m, gain: (t) => 0.2 * t * (0.6 + 0.4 * Math.sin(t * 3 * 2 * Math.PI * 12)), wave: "saw" });
			filter(o, "lowpass", 1800);
			return done(st(room(o, 0.3)));
		},
	});
}
for (let i = 0; i < 4; i++) {
	add({
		id: `magic-${i + 1}`,
		name: `Magic sparkle ${i + 1}`,
		category: "musical",
		keywords: ["magic", "sparkle", "fairy", "glitter", "سحر"],
		render: () => {
			const o = buffer(1.6);
			const r = unit(860 + i);
			const notes = [84, 86, 88, 91, 93, 96, 98, 100];
			for (let k = 0; k < 12; k++) {
				const n = notes[(k + i) % notes.length] + (i % 2 ? 0 : -12);
				tone(o, { start: k * 0.07 + r() * 0.02, seconds: 0.6, freq: NOTE(n), gain: (t) => 0.25 * Math.exp(-t * 6) });
			}
			return done(pan(room(o, 0.3), (t) => -0.6 + 1.2 * t));
		},
	});
}

// ------------------------------------------------------------------ game jingles
const JINGLES: Array<[string, string, number[], Wave]> = [
	["level-up-1", "Level up 1", [72, 76, 79, 84], "square"],
	["level-up-2", "Level up 2", [67, 72, 76, 79, 84], "triangle"],
	["level-up-3", "Level up 3", [60, 64, 67, 72, 76, 79, 84], "square"],
	["level-up-4", "Level up 4", [79, 84, 88, 91], "triangle"],
	["lose-1", "You lose 1", [72, 71, 70, 69], "square"],
	["lose-2", "You lose 2", [67, 63, 60, 55], "triangle"],
	["lose-3", "You lose 3", [64, 60, 57, 52], "square"],
	["bonus-1", "Bonus 1", [84, 88, 84, 88, 91], "square"],
	["bonus-2", "Bonus 2", [76, 79, 84, 79, 84, 88], "triangle"],
	["unlock", "Unlocked", [72, 79, 84, 91], "square"],
	["key", "Key collected", [88, 91, 96], "triangle"],
	["checkpoint", "Checkpoint", [72, 76, 72, 79], "square"],
];
for (const [id, name, notes, wave] of JINGLES) {
	add({
		id: `game-${id}`,
		name,
		category: "game",
		keywords: ["game", "jingle", "8-bit", "chiptune", ...name.toLowerCase().split(" ")],
		render: () => {
			const step = 0.09;
			const o = buffer(step * notes.length + 0.3);
			notes.forEach((n, k) => tone(o, { start: k * step, seconds: k === notes.length - 1 ? 0.3 : step, freq: NOTE(n), gain: (t) => 0.3 * (k === notes.length - 1 ? Math.exp(-t * 3) : 1), wave }));
			filter(o, "lowpass", 6000);
			return done(st(o));
		},
	});
}
for (let i = 0; i < 6; i++) {
	add({
		id: `power-${i + 1}`,
		name: `Power-up ${i + 1}`,
		category: "game",
		keywords: ["power up", "boost", "game", "upgrade", "طاقة"],
		render: () => {
			const len = 0.4 + i * 0.1;
			const o = buffer(len);
			tone(o, { seconds: len, freq: (t) => (200 + i * 60) * (4 + i * 0.5) ** t * (1 + 0.05 * Math.sign(Math.sin(t * 120))), gain: (t) => 0.35 * (1 - t * 0.5), wave: i % 2 ? "square" : "triangle" });
			filter(o, "lowpass", 5000);
			return done(st(o));
		},
	});
}
for (let i = 0; i < 2; i++) {
	add({
		id: `timer-${i + 1}`,
		name: `Fast timer ${i + 1}`,
		category: "game",
		keywords: ["timer", "hurry", "countdown", "tick", "مؤقت"],
		render: () => {
			const o = buffer(3);
			const step = 0.25 - i * 0.08;
			for (let at = 0, k = 0; at < 2.9; at += step, k++) tone(o, { start: at, seconds: 0.04, freq: k % 4 === 0 ? 1800 : 1300, gain: 0.4, wave: "square" });
			filter(o, "lowpass", 4000);
			return done(st(o));
		},
	});
}

export const EXTRA_SFX: MoreSfx[] = out;
