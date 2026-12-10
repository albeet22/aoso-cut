// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** More moving backgrounds: families of original designs in many colour sets. */
import type { AnimatedBackground, Ctx2D } from "./presets";

function blob(ctx: Ctx2D, x: number, y: number, r: number, color: string) {
	const g = ctx.createRadialGradient(x, y, 0, x, y, r);
	g.addColorStop(0, color);
	g.addColorStop(1, "rgba(0,0,0,0)");
	ctx.fillStyle = g;
	ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function hash(n: number): number {
	const x = Math.sin(n * 127.1) * 43758.5453;
	return x - Math.floor(x);
}

function rgba(hex: string, a: number): string {
	const v = Number.parseInt(hex.slice(1), 16);
	return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

export const PALETTES: Array<[string, string, string[]]> = [
	["peach", "Peach", ["#ffb88c", "#ff6f91", "#ffc75f"]],
	["lagoon", "Lagoon", ["#00c9a7", "#0089ba", "#2c73d2"]],
	["berry", "Berry", ["#845ec2", "#d65db1", "#ff6f91"]],
	["forest", "Forest", ["#1b4332", "#40916c", "#95d5b2"]],
	["fire", "Fire", ["#ff4800", "#ff9e00", "#ffd000"]],
	["ice", "Ice", ["#caf0f8", "#90e0ef", "#00b4d8"]],
	["night", "Midnight", ["#03045e", "#3a0ca3", "#7209b7"]],
	["candy", "Candy", ["#ff99c8", "#fcf6bd", "#a9def9"]],
	["desert", "Desert", ["#e9c46a", "#f4a261", "#e76f51"]],
	["royal", "Royal", ["#240046", "#5a189a", "#c77dff"]],
	["mint", "Mint", ["#d8f3dc", "#74c69d", "#2d6a4f"]],
	["neon", "Neon", ["#f72585", "#4361ee", "#4cc9f0"]],
];

const out: AnimatedBackground[] = [];

export type Palette = [id: string, name: string, colors: string[]];

/** Flow and bokeh for every palette; rays, stripes, circles and dots for `patterned`. */
export function paletteFamilies(palettes: Palette[], patterned: Palette[]): AnimatedBackground[] {
	const out: AnimatedBackground[] = [];
	for (const [id, name, [a, b, c]] of palettes) {
		out.push({
			id: `flow-${id}`,
			name: `${name} flow`,
			draw: (ctx, w, h, t) => {
				const ang = t * 0.12;
				const r = Math.hypot(w, h) / 2;
				const g = ctx.createLinearGradient(w / 2 - Math.cos(ang) * r, h / 2 - Math.sin(ang) * r, w / 2 + Math.cos(ang) * r, h / 2 + Math.sin(ang) * r);
				g.addColorStop(0, a);
				g.addColorStop(0.5, b);
				g.addColorStop(1, c);
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, w, h);
				blob(ctx, w * (0.5 + 0.35 * Math.sin(t * 0.27)), h * (0.5 + 0.3 * Math.cos(t * 0.21)), Math.max(w, h) * 0.4, rgba(c, 0.35));
			},
		});
		out.push({
			id: `bokeh-${id}`,
			name: `${name} bokeh`,
			draw: (ctx, w, h, t) => {
				const g = ctx.createLinearGradient(0, 0, 0, h);
				g.addColorStop(0, "#0a0a12");
				g.addColorStop(1, rgba(a, 1).replace(/[\d.]+\)$/, "1)"));
				ctx.fillStyle = "#0a0a12";
				ctx.fillRect(0, 0, w, h);
				ctx.globalAlpha = 0.35;
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, w, h);
				ctx.globalAlpha = 1;
				ctx.globalCompositeOperation = "lighter";
				const s = Math.min(w, h);
				for (let i = 0; i < 26; i++) {
					const col = [a, b, c][i % 3];
					const x = ((hash(i) + t * 0.01 * (0.5 + hash(i + 9))) % 1) * w;
					const y = (hash(i + 3) * 1.2 - 0.1) * h + Math.sin(t * 0.4 + i) * s * 0.03;
					const r = s * (0.03 + 0.08 * hash(i + 5));
					ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t * 0.8 + i) ** 2;
					ctx.fillStyle = col;
					ctx.beginPath();
					ctx.arc(x, y, r, 0, Math.PI * 2);
					ctx.fill();
				}
				ctx.globalAlpha = 1;
				ctx.globalCompositeOperation = "source-over";
			},
		});
	}
	for (const [id, name, [a, b, c]] of patterned) {
		out.push({
			id: `rays-${id}`,
			name: `${name} rays`,
			draw: (ctx, w, h, t) => {
				ctx.fillStyle = a;
				ctx.fillRect(0, 0, w, h);
				const r = Math.hypot(w, h);
				const n = 18;
				ctx.fillStyle = b;
				for (let i = 0; i < n; i += 2) {
					const a0 = t * 0.15 + (i / n) * Math.PI * 2;
					const a1 = a0 + Math.PI / n;
					ctx.beginPath();
					ctx.moveTo(w / 2, h / 2);
					ctx.lineTo(w / 2 + Math.cos(a0) * r, h / 2 + Math.sin(a0) * r);
					ctx.lineTo(w / 2 + Math.cos(a1) * r, h / 2 + Math.sin(a1) * r);
					ctx.closePath();
					ctx.fill();
				}
				blob(ctx, w / 2, h / 2, Math.min(w, h) * 0.5, rgba(c, 0.6));
			},
		});
		out.push({
			id: `stripes-${id}`,
			name: `${name} stripes`,
			draw: (ctx, w, h, t) => {
				ctx.fillStyle = a;
				ctx.fillRect(0, 0, w, h);
				ctx.save();
				ctx.translate(w / 2, h / 2);
				ctx.rotate(-Math.PI / 4);
				const size = Math.max(w, h) / 10;
				const span = Math.hypot(w, h);
				const shift = (t * size * 0.5) % (size * 2);
				ctx.fillStyle = b;
				for (let x = -span - size * 2; x < span; x += size * 2) ctx.fillRect(x + shift, -span, size, span * 2);
				ctx.restore();
			},
		});
		out.push({
			id: `circles-${id}`,
			name: `${name} ripples`,
			draw: (ctx, w, h, t) => {
				ctx.fillStyle = a;
				ctx.fillRect(0, 0, w, h);
				const step = Math.min(w, h) / 7;
				const far = Math.hypot(w, h) / 2;
				ctx.lineWidth = step * 0.35;
				for (let r = (t * step * 0.6) % step; r < far; r += step) {
					ctx.strokeStyle = rgba(r / step % 2 < 1 ? b : c, 0.6 * (1 - r / far) + 0.2);
					ctx.beginPath();
					ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
					ctx.stroke();
				}
			},
		});
		out.push({
			id: `dots-${id}`,
			name: `${name} dots`,
			draw: (ctx, w, h, t) => {
				ctx.fillStyle = a;
				ctx.fillRect(0, 0, w, h);
				const step = Math.min(w, h) / 9;
				const ox = (t * step * 0.3) % step;
				const oy = (t * step * 0.2) % step;
				ctx.fillStyle = b;
				for (let y = -step; y < h + step; y += step) {
					for (let x = -step; x < w + step; x += step) {
						const r = step * (0.12 + 0.08 * Math.sin(t + x * 0.01 + y * 0.013));
						ctx.beginPath();
						ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
						ctx.fill();
					}
				}
			},
		});
	}
	return out;
}

out.push(...paletteFamilies(PALETTES, PALETTES.slice(0, 6)));
out.push({
	id: "night-sky",
	name: "Starry night",
	draw: (ctx, w, h, t) => {
		const g = ctx.createLinearGradient(0, 0, 0, h);
		g.addColorStop(0, "#020617");
		g.addColorStop(1, "#1e1b4b");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, w, h);
		for (let i = 0; i < 220; i++) {
			const tw = 0.4 + 0.6 * Math.sin(t * (1 + hash(i) * 2) + i) ** 2;
			ctx.fillStyle = `rgba(255,255,255,${tw})`;
			const s = 1 + hash(i + 7) * 2.2 * (Math.min(w, h) / 1080);
			ctx.fillRect(hash(i) * w, hash(i + 1) * h, s, s);
		}
	},
});
out.push({
	id: "snowfall",
	name: "Snowfall",
	draw: (ctx, w, h, t) => {
		const g = ctx.createLinearGradient(0, 0, 0, h);
		g.addColorStop(0, "#1e3a5f");
		g.addColorStop(1, "#7aa5d2");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, w, h);
		ctx.fillStyle = "rgba(255,255,255,0.9)";
		for (let i = 0; i < 160; i++) {
			const speed = 0.04 + hash(i) * 0.08;
			const y = ((hash(i + 2) + t * speed) % 1.1) * h - h * 0.05;
			const x = hash(i + 4) * w + Math.sin(t + i) * w * 0.01;
			const r = (1.5 + hash(i + 6) * 3.5) * (Math.min(w, h) / 1080);
			ctx.beginPath();
			ctx.arc(x, y, r, 0, Math.PI * 2);
			ctx.fill();
		}
	},
});
out.push({
	id: "rising-bubbles",
	name: "Rising bubbles",
	draw: (ctx, w, h, t) => {
		const g = ctx.createLinearGradient(0, 0, 0, h);
		g.addColorStop(0, "#0077b6");
		g.addColorStop(1, "#03045e");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, w, h);
		ctx.strokeStyle = "rgba(255,255,255,0.5)";
		ctx.lineWidth = Math.max(1, Math.min(w, h) / 400);
		for (let i = 0; i < 60; i++) {
			const speed = 0.03 + hash(i) * 0.06;
			const y = h * 1.05 - ((hash(i + 2) + t * speed) % 1.1) * h;
			const x = hash(i + 4) * w + Math.sin(t * 1.5 + i) * w * 0.012;
			const r = (4 + hash(i + 6) * 16) * (Math.min(w, h) / 1080);
			ctx.beginPath();
			ctx.arc(x, y, r, 0, Math.PI * 2);
			ctx.stroke();
		}
	},
});
out.push({
	id: "falling-confetti",
	name: "Falling confetti",
	draw: (ctx, w, h, t) => {
		ctx.fillStyle = "#fff8f0";
		ctx.fillRect(0, 0, w, h);
		const cols = ["#ff595e", "#ffca3a", "#8ac926", "#1982c4", "#6a4c93", "#ff7eb6"];
		const s = Math.min(w, h) / 1080;
		for (let i = 0; i < 120; i++) {
			const speed = 0.05 + hash(i) * 0.08;
			const y = ((hash(i + 2) + t * speed) % 1.1) * h - h * 0.05;
			const x = hash(i + 4) * w + Math.sin(t * 2 + i) * w * 0.015;
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(t * (1 + hash(i)) + i);
			ctx.fillStyle = cols[i % cols.length];
			ctx.fillRect(-9 * s, -4 * s, 18 * s, 8 * s);
			ctx.restore();
		}
	},
});
for (const [id, name, sky, grid] of [["synth", "Retro grid", ["#12002b", "#ff2a6d"], "#ff2a6d"], ["cyber", "Cyber grid", ["#000814", "#00b4d8"], "#00f5d4"]] as const) {
	out.push({
		id: `grid-${id}`,
		name,
		draw: (ctx, w, h, t) => {
			const g = ctx.createLinearGradient(0, 0, 0, h);
			g.addColorStop(0, sky[0]);
			g.addColorStop(0.55, sky[1]);
			g.addColorStop(0.551, "#05010f");
			g.addColorStop(1, "#05010f");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
			const horizon = h * 0.55;
			ctx.strokeStyle = grid;
			ctx.lineWidth = Math.max(1, h / 400);
			for (let i = -12; i <= 12; i++) {
				ctx.beginPath();
				ctx.moveTo(w / 2 + i * w * 0.02, horizon);
				ctx.lineTo(w / 2 + i * w * 0.25, h);
				ctx.stroke();
			}
			for (let k = 0; k < 14; k++) {
				const z = (k + (t * 0.8) % 1) / 14;
				const y = horizon + (h - horizon) * z * z;
				ctx.globalAlpha = z;
				ctx.beginPath();
				ctx.moveTo(0, y);
				ctx.lineTo(w, y);
				ctx.stroke();
			}
			ctx.globalAlpha = 1;
		},
	});
}

export const MORE_ANIMATED_BACKGROUNDS: AnimatedBackground[] = out;
