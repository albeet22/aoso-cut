// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Moving backgrounds, drawn fresh for each frame (original designs). */
import { MORE_ANIMATED_BACKGROUNDS } from "./more-presets";
import { EXTRA_ANIMATED_BACKGROUNDS } from "./extra-presets";

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface AnimatedBackground {
	id: string;
	name: string;
	draw: (ctx: Ctx2D, width: number, height: number, t: number) => void;
}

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

export const ANIMATED_BACKGROUNDS: AnimatedBackground[] = [
	{
		id: "aurora",
		name: "Aurora",
		draw: (ctx, w, h, t) => {
			ctx.fillStyle = "#070b1f";
			ctx.fillRect(0, 0, w, h);
			ctx.globalCompositeOperation = "lighter";
			const s = Math.max(w, h);
			blob(ctx, w * (0.3 + 0.2 * Math.sin(t * 0.21)), h * (0.4 + 0.2 * Math.cos(t * 0.17)), s * 0.55, "rgba(20,200,170,0.55)");
			blob(ctx, w * (0.7 + 0.2 * Math.cos(t * 0.15)), h * (0.5 + 0.25 * Math.sin(t * 0.19)), s * 0.5, "rgba(130,60,220,0.5)");
			blob(ctx, w * (0.5 + 0.3 * Math.sin(t * 0.11 + 2)), h * (0.7 + 0.15 * Math.cos(t * 0.23)), s * 0.45, "rgba(40,120,255,0.45)");
			ctx.globalCompositeOperation = "source-over";
		},
	},
	{
		id: "sunset",
		name: "Sunset flow",
		draw: (ctx, w, h, t) => {
			const a = t * 0.15;
			const cx = w / 2;
			const cy = h / 2;
			const r = Math.hypot(w, h) / 2;
			const g = ctx.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
			g.addColorStop(0, "#ff7a18");
			g.addColorStop(0.5, "#ff2e63");
			g.addColorStop(1, "#5b2bd6");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
			blob(ctx, w * (0.5 + 0.3 * Math.sin(t * 0.3)), h * 0.35, Math.max(w, h) * 0.35, "rgba(255,230,150,0.35)");
		},
	},
	{
		id: "ocean",
		name: "Ocean waves",
		draw: (ctx, w, h, t) => {
			const g = ctx.createLinearGradient(0, 0, 0, h);
			g.addColorStop(0, "#0b3d91");
			g.addColorStop(1, "#00b4d8");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
			for (let layer = 0; layer < 4; layer++) {
				const base = h * (0.45 + layer * 0.14);
				const amp = h * (0.03 + layer * 0.012);
				const speed = 0.6 + layer * 0.25;
				ctx.beginPath();
				ctx.moveTo(0, h);
				for (let x = 0; x <= w; x += Math.max(4, w / 120)) {
					const y = base + Math.sin(x / (w * 0.18) + t * speed + layer) * amp + Math.sin(x / (w * 0.07) - t * speed * 1.3) * amp * 0.35;
					ctx.lineTo(x, y);
				}
				ctx.lineTo(w, h);
				ctx.closePath();
				ctx.fillStyle = `rgba(255,255,255,${0.06 + layer * 0.03})`;
				ctx.fill();
			}
		},
	},
	{
		id: "bokeh",
		name: "Bokeh lights",
		draw: (ctx, w, h, t) => {
			const g = ctx.createLinearGradient(0, 0, w, h);
			g.addColorStop(0, "#1a1033");
			g.addColorStop(1, "#311a1a");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
			ctx.globalCompositeOperation = "lighter";
			for (let i = 0; i < 28; i++) {
				const speed = 0.02 + hash(i) * 0.05;
				const x = w * ((hash(i + 10) + Math.sin(t * 0.2 + i) * 0.03) % 1);
				const y = h * (1.1 - ((hash(i + 20) + t * speed) % 1.2));
				const r = Math.min(w, h) * (0.03 + hash(i + 30) * 0.08);
				const hue = 20 + hash(i + 40) * 60;
				const alpha = 0.18 + 0.15 * Math.sin(t * (0.5 + hash(i)) + i);
				blob(ctx, x, y, r, `hsla(${hue},90%,65%,${Math.max(0.05, alpha)})`);
			}
			ctx.globalCompositeOperation = "source-over";
		},
	},
	{
		id: "neon-grid",
		name: "Neon grid",
		draw: (ctx, w, h, t) => {
			const g = ctx.createLinearGradient(0, 0, 0, h);
			g.addColorStop(0, "#12002b");
			g.addColorStop(0.55, "#3b0a5e");
			g.addColorStop(0.56, "#0b0016");
			g.addColorStop(1, "#05000c");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, w, h);
			const horizon = h * 0.55;
			// Sun
			const sun = ctx.createLinearGradient(0, horizon - h * 0.3, 0, horizon);
			sun.addColorStop(0, "#ffd319");
			sun.addColorStop(1, "#ff2975");
			ctx.fillStyle = sun;
			ctx.beginPath();
			ctx.arc(w / 2, horizon, h * 0.22, Math.PI, 0);
			ctx.fill();
			ctx.strokeStyle = "rgba(255,41,200,0.8)";
			ctx.lineWidth = Math.max(1, h / 360);
			// Moving horizontal lines (perspective).
			for (let i = 0; i < 14; i++) {
				const p = ((i + (t * 0.8) % 1) / 14) ** 2;
				const y = horizon + p * (h - horizon);
				ctx.beginPath();
				ctx.moveTo(0, y);
				ctx.lineTo(w, y);
				ctx.stroke();
			}
			for (let i = -12; i <= 12; i++) {
				ctx.beginPath();
				ctx.moveTo(w / 2 + i * (w / 60), horizon);
				ctx.lineTo(w / 2 + i * (w / 6), h);
				ctx.stroke();
			}
		},
	},
	{
		id: "candy",
		name: "Pastel candy",
		draw: (ctx, w, h, t) => {
			ctx.fillStyle = "#fde7f3";
			ctx.fillRect(0, 0, w, h);
			const s = Math.max(w, h);
			blob(ctx, w * (0.25 + 0.15 * Math.sin(t * 0.25)), h * (0.3 + 0.15 * Math.cos(t * 0.2)), s * 0.5, "rgba(255,170,210,0.8)");
			blob(ctx, w * (0.75 + 0.15 * Math.cos(t * 0.22)), h * (0.35 + 0.2 * Math.sin(t * 0.18)), s * 0.45, "rgba(170,210,255,0.8)");
			blob(ctx, w * (0.5 + 0.25 * Math.sin(t * 0.17 + 1)), h * (0.8 + 0.1 * Math.cos(t * 0.27)), s * 0.45, "rgba(200,255,220,0.8)");
		},
	},
	...MORE_ANIMATED_BACKGROUNDS,
	...EXTRA_ANIMATED_BACKGROUNDS,
];

export function getAnimatedBackground(id: string): AnimatedBackground | null {
	return ANIMATED_BACKGROUNDS.find((b) => b.id === id) ?? null;
}
