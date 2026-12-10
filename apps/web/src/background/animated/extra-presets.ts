// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** The third set of moving backgrounds: more colour sets and new original designs. */
import { PALETTES, type Palette, paletteFamilies } from "./more-presets";
import type { AnimatedBackground, Ctx2D } from "./presets";

const NEW_PALETTES: Palette[] = [
	["sunrise", "Sunrise", ["#ff9a8b", "#ff6a88", "#ffd3a5"]],
	["ocean", "Ocean", ["#0f2027", "#2c5364", "#4ca1af"]],
	["grape", "Grape", ["#41295a", "#2f0743", "#a044ff"]],
	["lemon", "Lemon", ["#f9f871", "#ffc75f", "#ff9671"]],
	["emerald", "Emerald", ["#004d40", "#00897b", "#64ffda"]],
	["cherry", "Cherry", ["#5c0120", "#c9184a", "#ff758f"]],
	["sky", "Sky", ["#89f7fe", "#66a6ff", "#cfe9ff"]],
	["coral", "Coral", ["#ff7e5f", "#feb47b", "#ffcba4"]],
	["galaxy", "Galaxy", ["#0b0033", "#370617", "#6a00f4"]],
	["cotton", "Cotton candy", ["#fbc2eb", "#a6c1ee", "#fddbff"]],
	["lava", "Lava", ["#200122", "#6f0000", "#ff4e00"]],
	["arctic", "Arctic", ["#e0f7fa", "#80deea", "#26c6da"]],
	["gold", "Gold", ["#3d2b00", "#b8860b", "#ffe08a"]],
	["silver", "Silver", ["#232526", "#757f9a", "#d7dde8"]],
	["jungle", "Jungle", ["#0b3d0b", "#2d6a4f", "#b7e4c7"]],
	["sakura", "Sakura", ["#ffe5ec", "#ffb3c6", "#fb6f92"]],
	["dusk", "Dusk", ["#2c3e50", "#fd746c", "#ff9068"]],
	["mango", "Mango", ["#ffe259", "#ffa751", "#ff6f3c"]],
	["steel", "Steel", ["#1f2937", "#4b5563", "#9ca3af"]],
	["electric", "Electric", ["#00f5a0", "#00d9f5", "#7b2ff7"]],
	["wine", "Wine", ["#2b0a12", "#6d1a36", "#b23a48"]],
	["sand", "Sand", ["#c2b280", "#e6d3a3", "#f5ebd7"]],
	["lilac", "Lilac", ["#e0c3fc", "#8ec5fc", "#c8a2ff"]],
	["teal", "Teal", ["#003b46", "#07575b", "#66a5ad"]],
];

const ALL: Palette[] = [...(PALETTES as Palette[]), ...NEW_PALETTES];

function hash(n: number): number {
	const x = Math.sin(n * 127.1 + 7.7) * 43758.5453;
	return x - Math.floor(x);
}

function rgba(hex: string, a: number): string {
	const v = Number.parseInt(hex.slice(1), 16);
	return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

function base(ctx: Ctx2D, w: number, h: number, top: string, bottom: string) {
	const g = ctx.createLinearGradient(0, 0, 0, h);
	g.addColorStop(0, top);
	g.addColorStop(1, bottom);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, w, h);
}

type Design = {
	id: string;
	name: string;
	draw: (ctx: Ctx2D, w: number, h: number, t: number, c: string[]) => void;
};

const DESIGNS: Design[] = [
	{
		id: "waves",
		name: "waves",
		draw: (ctx, w, h, t, [a, b, c]) => {
			base(ctx, w, h, a, b);
			for (let k = 0; k < 4; k++) {
				ctx.fillStyle = rgba(k % 2 ? c : b, 0.28 + k * 0.08);
				ctx.beginPath();
				ctx.moveTo(0, h);
				const yBase = h * (0.45 + k * 0.13);
				for (let x = 0; x <= w; x += w / 48) {
					const y = yBase + Math.sin(x / w * Math.PI * (2 + k) + t * (0.6 + k * 0.25)) * h * 0.05;
					ctx.lineTo(x, y);
				}
				ctx.lineTo(w, h);
				ctx.closePath();
				ctx.fill();
			}
		},
	},
	{
		id: "spin",
		name: "swirl",
		draw: (ctx, w, h, t, [a, b, c]) => {
			const cx = w / 2;
			const cy = h / 2;
			const r = Math.hypot(w, h);
			const n = 18;
			for (let i = 0; i < n; i++) {
				const a0 = t * 0.25 + (i / n) * Math.PI * 2;
				ctx.fillStyle = [a, b, c][i % 3];
				ctx.beginPath();
				ctx.moveTo(cx, cy);
				ctx.arc(cx, cy, r, a0, a0 + (Math.PI * 2) / n + 0.01);
				ctx.closePath();
				ctx.fill();
			}
			const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.6);
			g.addColorStop(0, rgba(c, 0.6));
			g.addColorStop(1, "rgba(0,0,0,0)");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
		},
	},
	{
		id: "mesh",
		name: "glow",
		draw: (ctx, w, h, t, [a, b, c]) => {
			ctx.fillStyle = a;
			ctx.fillRect(0, 0, w, h);
			const s = Math.max(w, h);
			const spots: Array<[number, number, string]> = [
				[0.25 + 0.2 * Math.sin(t * 0.3), 0.3 + 0.2 * Math.cos(t * 0.25), b],
				[0.75 + 0.2 * Math.cos(t * 0.27), 0.65 + 0.2 * Math.sin(t * 0.33), c],
				[0.5 + 0.3 * Math.sin(t * 0.19 + 2), 0.5 + 0.3 * Math.cos(t * 0.23 + 1), b],
			];
			for (const [x, y, col] of spots) {
				const g = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, s * 0.55);
				g.addColorStop(0, rgba(col, 0.85));
				g.addColorStop(1, rgba(col, 0));
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, w, h);
			}
		},
	},
	{
		id: "particles",
		name: "particles",
		draw: (ctx, w, h, t, [a, b, c]) => {
			base(ctx, w, h, a, b);
			const s = Math.min(w, h);
			for (let i = 0; i < 70; i++) {
				const speed = 0.03 + hash(i) * 0.06;
				const y = (1 - ((hash(i + 50) + t * speed) % 1)) * (h + 40) - 20;
				const x = hash(i + 100) * w + Math.sin(t + i) * s * 0.02;
				const r = s * (0.004 + hash(i + 7) * 0.012);
				ctx.fillStyle = rgba(c, 0.35 + 0.5 * hash(i + 3));
				ctx.beginPath();
				ctx.arc(x, y, r, 0, Math.PI * 2);
				ctx.fill();
			}
		},
	},
	{
		id: "sunburst",
		name: "sunburst",
		draw: (ctx, w, h, t, [a, b, c]) => {
			ctx.fillStyle = a;
			ctx.fillRect(0, 0, w, h);
			const cx = w / 2;
			const cy = h * 0.6;
			const r = Math.hypot(w, h);
			const n = 24;
			ctx.fillStyle = rgba(b, 0.7);
			for (let i = 0; i < n; i += 2) {
				const a0 = t * 0.1 + (i / n) * Math.PI * 2;
				ctx.beginPath();
				ctx.moveTo(cx, cy);
				ctx.arc(cx, cy, r, a0, a0 + (Math.PI * 2) / n);
				ctx.closePath();
				ctx.fill();
			}
			const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.35);
			g.addColorStop(0, c);
			g.addColorStop(1, rgba(c, 0));
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
		},
	},
	{
		id: "hex",
		name: "honeycomb",
		draw: (ctx, w, h, t, [a, b, c]) => {
			ctx.fillStyle = a;
			ctx.fillRect(0, 0, w, h);
			const size = Math.min(w, h) / 9;
			const dx = size * Math.sqrt(3);
			const dy = size * 1.5;
			let row = 0;
			for (let y = -size; y < h + size; y += dy, row++) {
				for (let x = -dx + (row % 2) * (dx / 2); x < w + dx; x += dx) {
					const wave = 0.5 + 0.5 * Math.sin(t * 1.2 - (x + y) / (size * 4));
					ctx.fillStyle = rgba(wave > 0.5 ? c : b, 0.15 + 0.55 * wave);
					ctx.beginPath();
					for (let k = 0; k < 6; k++) {
						const ang = Math.PI / 6 + (k * Math.PI) / 3;
						const px = x + Math.cos(ang) * size * 0.9;
						const py = y + Math.sin(ang) * size * 0.9;
						if (k === 0) ctx.moveTo(px, py);
						else ctx.lineTo(px, py);
					}
					ctx.closePath();
					ctx.fill();
				}
			}
		},
	},
	{
		id: "checks",
		name: "checks",
		draw: (ctx, w, h, t, [a, b]) => {
			ctx.fillStyle = a;
			ctx.fillRect(0, 0, w, h);
			const size = Math.min(w, h) / 6;
			const shift = (t * size * 0.4) % (size * 2);
			ctx.fillStyle = b;
			for (let y = -size * 2; y < h + size * 2; y += size) {
				for (let x = -size * 2; x < w + size * 2; x += size) {
					const ix = Math.round((x + size * 2) / size);
					const iy = Math.round((y + size * 2) / size);
					if ((ix + iy) % 2 === 0) ctx.fillRect(x + shift, y + shift, size, size);
				}
			}
		},
	},
	{
		id: "aurora",
		name: "aurora",
		draw: (ctx, w, h, t, [a, b, c]) => {
			base(ctx, w, h, "#05030f", a);
			ctx.globalCompositeOperation = "lighter";
			for (let k = 0; k < 3; k++) {
				const col = [b, c, a][k];
				ctx.strokeStyle = rgba(col, 0.18);
				ctx.lineWidth = h * 0.12;
				ctx.beginPath();
				for (let x = 0; x <= w; x += w / 40) {
					const y = h * (0.3 + k * 0.12) + Math.sin(x / w * 5 + t * (0.4 + k * 0.15)) * h * 0.08;
					if (x === 0) ctx.moveTo(x, y);
					else ctx.lineTo(x, y);
				}
				ctx.stroke();
			}
			ctx.globalCompositeOperation = "source-over";
		},
	},
];

const out: AnimatedBackground[] = [
	// Old palettes that only had flow and bokeh get the pattern families too.
	...paletteFamilies([], (PALETTES as Palette[]).slice(6)),
	...paletteFamilies(NEW_PALETTES, NEW_PALETTES),
];
for (const design of DESIGNS) {
	for (const [id, name, colors] of ALL) {
		out.push({
			id: `${design.id}-${id}`,
			name: `${name} ${design.name}`,
			draw: (ctx, w, h, t) => design.draw(ctx, w, h, t, colors),
		});
	}
}

export const EXTRA_ANIMATED_BACKGROUNDS: AnimatedBackground[] = out;
