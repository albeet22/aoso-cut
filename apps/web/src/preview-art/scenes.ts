// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

/**
 * Twelve small landscapes and still lifes, drawn here, that stand in for
 * photos in the template cards until a project has some of its own. They are
 * square, with nothing important near the edges, so any frame can crop them.
 */

export type SceneName =
	| "hills"
	| "sea"
	| "city"
	| "forest"
	| "dunes"
	| "table"
	| "balloons"
	| "portrait"
	| "stage"
	| "garden"
	| "pitch"
	| "room";

const S = 480;
type Ctx = CanvasRenderingContext2D;

/** The same "random" numbers every time: a scene never changes. */
function random(seed: number): () => number {
	let state = seed * 9301 + 49297;
	return () => {
		state = (state * 9301 + 49297) % 233280;
		return state / 233280;
	};
}

function sky(c: Ctx, ...stops: string[]): void {
	const g = c.createLinearGradient(0, 0, 0, S);
	stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color));
	c.fillStyle = g;
	c.fillRect(0, 0, S, S);
}

function disc(c: Ctx, x: number, y: number, r: number, color: string): void {
	c.fillStyle = color;
	c.beginPath();
	c.arc(x, y, r, 0, Math.PI * 2);
	c.fill();
}

/** A soft round light. */
function glow(c: Ctx, x: number, y: number, r: number, color: string): void {
	const g = c.createRadialGradient(x, y, 0, x, y, r);
	g.addColorStop(0, color);
	g.addColorStop(1, `${color.slice(0, 7)}00`);
	c.fillStyle = g;
	c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Land under a line made of two waves. */
function ridge(c: Ctx, y: number, height: number, wave: number, phase: number, color: string): void {
	c.fillStyle = color;
	c.beginPath();
	c.moveTo(0, S);
	for (let x = 0; x <= S; x += 6) {
		const t = (x / S) * Math.PI * 2;
		c.lineTo(x, y - Math.sin(t * wave + phase) * height - Math.sin(t * wave * 2.3 + phase * 1.7) * height * 0.35);
	}
	c.lineTo(S, S);
	c.closePath();
	c.fill();
}

const DRAW: Record<SceneName, (c: Ctx) => void> = {
	hills: (c) => {
		sky(c, "#4c6a86", "#8f9aa0", "#e0bd98");
		disc(c, 330, 150, 27, "#f4dfb9");
		ridge(c, 262, 26, 0.9, 0.4, "#6f7f7b");
		ridge(c, 312, 30, 0.8, 2.2, "#4c5f5c");
		ridge(c, 374, 26, 0.7, 4.4, "#2b3a38");
	},
	sea: (c) => {
		sky(c, "#3f7f93", "#8fc0bd", "#f3cfa2", "#f3cfa2");
		glow(c, 240, 236, 150, "#fff1cfcc");
		disc(c, 240, 232, 34, "#fff3d8");
		const g = c.createLinearGradient(0, 246, 0, S);
		g.addColorStop(0, "#5fa3a6");
		g.addColorStop(1, "#123f4f");
		c.fillStyle = g;
		c.fillRect(0, 246, S, S - 246);
		const r = random(3);
		for (let i = 0; i < 70; i++) {
			const y = 250 + r() ** 1.5 * 220;
			const spread = 26 + (y - 246) * 0.5;
			c.fillStyle = `rgba(255,240,205,${0.5 - (y - 246) / 620})`;
			c.fillRect(240 + (r() - 0.5) * spread * 2, y, 10 + r() * 26, 2);
		}
		c.fillStyle = "#1c3a42";
		c.beginPath();
		c.moveTo(118, 262);
		c.quadraticCurveTo(140, 276, 166, 262);
		c.closePath();
		c.fill();
		c.fillStyle = "#f6efe2";
		c.beginPath();
		c.moveTo(141, 260);
		c.lineTo(141, 200);
		c.lineTo(170, 256);
		c.closePath();
		c.fill();
	},
	city: (c) => {
		sky(c, "#0e1430", "#2c2a5a", "#7b4a77");
		disc(c, 356, 104, 20, "#f0ead8");
		const r = random(11);
		for (const [base, color, lit] of [[250, "#211f47", 0.14], [300, "#14132f", 0.34], [352, "#0a0a1a", 0.5]] as const) {
			for (let x = -10; x < S; ) {
				const w = 34 + r() * 38;
				const top = base - r() * 120;
				c.fillStyle = color;
				c.fillRect(x, top, w, S - top);
				for (let wy = top + 10; wy < S; wy += 14) {
					for (let wx = x + 6; wx < x + w - 8; wx += 11) {
						if (r() > lit * 0.7) continue;
						c.fillStyle = r() > 0.25 ? "#f3c46b" : "#9fd3e8";
						c.fillRect(wx, wy, 5, 7);
					}
				}
				x += w + 3;
			}
		}
	},
	forest: (c) => {
		sky(c, "#a9c4bd", "#d5e0d3", "#8fae9f");
		const r = random(5);
		for (const [base, height, color] of [[250, 90, "#8fb0a4"], [310, 130, "#5b8577"], [380, 180, "#2c5347"], [470, 230, "#11302a"]] as const) {
			c.fillStyle = color;
			for (let x = -20; x < S + 20; x += 22 + r() * 22) {
				const h = height * (0.6 + r() * 0.5);
				const w = h * 0.34;
				c.beginPath();
				for (let k = 0; k < 4; k++) {
					const y = base - h + (h * k) / 4;
					const half = (w * (k + 1.4)) / 5.4;
					c.moveTo(x, y);
					c.lineTo(x + half, y + h / 3);
					c.lineTo(x - half, y + h / 3);
				}
				c.fill();
			}
			c.fillRect(0, base - 6, S, S);
		}
	},
	dunes: (c) => {
		sky(c, "#e9b776", "#f4d6a0", "#f1c98f");
		disc(c, 140, 128, 30, "#fff2d4");
		for (const [y, light, shade, bend] of [[250, "#dca25f", "#b8783f", 0.7], [318, "#cf8d4a", "#9c5d2f", 0.35], [396, "#b87038", "#7b4421", 0.6]] as const) {
			c.fillStyle = light;
			c.beginPath();
			c.moveTo(0, y + 30);
			c.quadraticCurveTo(S * bend * 0.6, y - 56, S * bend, y - 40);
			c.quadraticCurveTo(S * 0.86, y + 12, S, y - 8);
			c.lineTo(S, S);
			c.lineTo(0, S);
			c.closePath();
			c.fill();
			c.fillStyle = shade;
			c.beginPath();
			c.moveTo(S * bend, y - 40);
			c.quadraticCurveTo(S * bend + 12, y + 60, S * (bend - 0.2), S);
			c.lineTo(S, S);
			c.lineTo(S, y - 8);
			c.quadraticCurveTo(S * 0.86, y + 12, S * bend, y - 40);
			c.fill();
		}
	},
	table: (c) => {
		c.fillStyle = "#7a5237";
		c.fillRect(0, 0, S, S);
		for (let x = 0; x < S; x += 60) {
			c.fillStyle = (x / 60) % 2 ? "#714a31" : "#84593c";
			c.fillRect(x, 0, 57, S);
		}
		disc(c, 246, 262, 122, "#00000033");
		disc(c, 240, 252, 120, "#f1ece2");
		disc(c, 240, 252, 90, "#e2dace");
		disc(c, 226, 244, 58, "#c8452f");
		disc(c, 226, 244, 48, "#dd6a3b");
		const r = random(8);
		for (let i = 0; i < 26; i++) {
			const a = r() * Math.PI * 2;
			const d = Math.sqrt(r()) * 44;
			disc(c, 226 + Math.cos(a) * d, 244 + Math.sin(a) * d, 3 + r() * 5, ["#f6d58a", "#7fa04b", "#a8321f", "#fbeecb"][i % 4]);
		}
		c.fillStyle = "#6f9a48";
		for (const a of [0.2, 0.8, 1.4]) {
			c.beginPath();
			c.ellipse(286, 288, 34, 11, a, 0, Math.PI * 2);
			c.fill();
		}
		disc(c, 384, 122, 52, "#00000030");
		disc(c, 380, 116, 50, "#e9e3d8");
		disc(c, 380, 116, 38, "#6b4226");
		disc(c, 376, 112, 24, "#a8713f");
	},
	balloons: (c) => {
		sky(c, "#bfe0ea", "#f6e6cf");
		const r = random(21);
		for (let i = 0; i < 60; i++) {
			c.fillStyle = ["#e0685e", "#f0b545", "#5aa38f", "#5a7fc2", "#c66b9e"][i % 5];
			c.save();
			c.translate(r() * S, r() * S);
			c.rotate(r() * 3);
			c.fillRect(-5, -2, 10, 4);
			c.restore();
		}
		for (const [x, y, rad, color] of [[150, 190, 56, "#e0685e"], [250, 140, 62, "#f0b545"], [338, 206, 54, "#5a7fc2"], [204, 266, 50, "#5aa38f"], [296, 286, 46, "#c66b9e"]] as const) {
			c.strokeStyle = "#6b6257";
			c.lineWidth = 1.6;
			c.beginPath();
			c.moveTo(x, y + rad * 1.15);
			c.quadraticCurveTo(x + (244 - x) * 0.4, 390, 244, 470);
			c.stroke();
			c.fillStyle = color;
			c.beginPath();
			c.ellipse(x, y, rad * 0.88, rad * 1.08, 0, 0, Math.PI * 2);
			c.fill();
			c.fillStyle = "#ffffff66";
			c.beginPath();
			c.ellipse(x - rad * 0.32, y - rad * 0.42, rad * 0.14, rad * 0.3, 0.5, 0, Math.PI * 2);
			c.fill();
		}
	},
	portrait: (c) => {
		sky(c, "#c98f63", "#e8bd8b", "#8a5a4a");
		const r = random(4);
		for (let i = 0; i < 16; i++) glow(c, r() * S, r() * 330, 26 + r() * 34, "#ffe6b8aa");
		glow(c, 330, 170, 190, "#fff0cfcc");
		c.fillStyle = "#3a2a2c";
		c.beginPath();
		c.moveTo(74, S);
		c.quadraticCurveTo(96, 356, 198, 334);
		c.lineTo(282, 334);
		c.quadraticCurveTo(384, 356, 406, S);
		c.closePath();
		c.fill();
		c.fillStyle = "#b87a57";
		c.fillRect(212, 282, 56, 66);
		c.beginPath();
		c.ellipse(240, 226, 58, 74, 0, 0, Math.PI * 2);
		c.fill();
		c.fillStyle = "#2a1d1e";
		c.beginPath();
		c.moveTo(178, 246);
		c.bezierCurveTo(158, 112, 322, 108, 304, 246);
		c.bezierCurveTo(300, 196, 280, 178, 244, 176);
		c.bezierCurveTo(206, 178, 186, 196, 178, 246);
		c.fill();
		c.strokeStyle = "#ffe2b3";
		c.lineWidth = 5;
		c.beginPath();
		c.arc(240, 214, 76, -0.9, 0.55);
		c.stroke();
	},
	stage: (c) => {
		sky(c, "#0b0a18", "#231539", "#3a1c4c");
		for (const [x, tilt, color] of [[110, 0.34, "#ff5d8f"], [240, 0, "#ffd166"], [370, -0.34, "#5cc8ff"]] as const) {
			c.save();
			c.translate(x, 20);
			c.rotate(-tilt);
			const g = c.createLinearGradient(0, 0, 0, 400);
			g.addColorStop(0, `${color}cc`);
			g.addColorStop(1, `${color}00`);
			c.fillStyle = g;
			c.beginPath();
			c.moveTo(-7, 0);
			c.lineTo(7, 0);
			c.lineTo(84, 420);
			c.lineTo(-84, 420);
			c.closePath();
			c.fill();
			c.restore();
			disc(c, x, 20, 9, "#ffffff");
		}
		const r = random(13);
		c.fillStyle = "#07060f";
		for (let x = 6; x < S; x += 30) {
			const y = 392 + r() * 30;
			disc(c, x, y, 17, "#07060f");
			c.fillRect(x - 20, y + 12, 40, S);
			if (r() > 0.55) {
				c.save();
				c.translate(x + 12, y + 12);
				c.rotate((r() - 0.5) * 0.6);
				c.fillRect(-5, -76, 9, 80);
				c.restore();
			}
		}
	},
	garden: (c) => {
		sky(c, "#e9d3cc", "#c9d3b4", "#5d7f50");
		const r = random(17);
		for (let i = 0; i < 12; i++) glow(c, r() * S, r() * 260, 24 + r() * 34, "#fff6e4aa");
		c.lineWidth = 3;
		for (let i = 0; i < 34; i++) {
			const x = r() * S;
			const y = 210 + (i / 34) * 250;
			const size = 9 + (i / 34) * 27;
			c.strokeStyle = "#3f6a3c";
			c.beginPath();
			c.moveTo(x, y);
			c.lineTo(x + (r() - 0.5) * 16, S);
			c.stroke();
			const color = ["#d9607a", "#e98fa0", "#f3c9c4", "#c94560"][i % 4];
			for (let k = 0; k < 6; k++) {
				const a = (k / 6) * Math.PI * 2;
				disc(c, x + Math.cos(a) * size * 0.55, y + Math.sin(a) * size * 0.55, size * 0.5, color);
			}
			disc(c, x, y, size * 0.36, "#f6d27a");
		}
	},
	pitch: (c) => {
		sky(c, "#0f1c2e", "#27435c", "#0f1c2e");
		for (const x of [96, 384]) {
			glow(c, x, 96, 130, "#ffffffaa");
			c.fillStyle = "#f5f8ff";
			for (let i = 0; i < 8; i++) c.fillRect(x - 28 + (i % 4) * 15, 84 + Math.floor(i / 4) * 14, 10, 9);
		}
		for (let i = 0; i < 8; i++) {
			c.fillStyle = i % 2 ? "#3f8a48" : "#4a9a52";
			const y = 236 + (i * (i + 9) * (S - 236)) / 136;
			c.fillRect(0, y, S, S - y);
		}
		c.strokeStyle = "#f2f7ef";
		c.lineWidth = 4;
		c.beginPath();
		c.ellipse(240, 372, 118, 40, 0, 0, Math.PI * 2);
		c.moveTo(0, 372);
		c.lineTo(S, 372);
		c.stroke();
		c.strokeRect(186, 196, 108, 48);
		c.lineWidth = 1;
		for (let x = 196; x < 294; x += 11) {
			c.beginPath();
			c.moveTo(x, 196);
			c.lineTo(x, 244);
			c.stroke();
		}
		disc(c, 262, 350, 17, "#fbfbfb");
		disc(c, 264, 350, 6, "#1c1c1c");
	},
	room: (c) => {
		c.fillStyle = "#d9cdbb";
		c.fillRect(0, 0, S, S);
		c.fillStyle = "#a98d6d";
		c.fillRect(0, 344, S, S - 344);
		c.fillStyle = "#f7f2e8";
		c.fillRect(92, 74, 176, 178);
		const g = c.createLinearGradient(0, 84, 0, 244);
		g.addColorStop(0, "#9cc4d3");
		g.addColorStop(1, "#eadfc4");
		c.fillStyle = g;
		c.fillRect(102, 84, 74, 158);
		c.fillRect(184, 84, 74, 158);
		c.fillStyle = "#fff4d633";
		c.beginPath();
		c.moveTo(102, 252);
		c.lineTo(258, 252);
		c.lineTo(400, S);
		c.lineTo(190, S);
		c.fill();
		c.fillStyle = "#4f6b64";
		c.beginPath();
		c.roundRect(150, 268, 230, 70, 16);
		c.roundRect(136, 306, 258, 62, 14);
		c.fill();
		c.fillStyle = "#e0b25a";
		c.beginPath();
		c.roundRect(176, 284, 48, 42, 8);
		c.fill();
		c.fillStyle = "#3f3428";
		c.fillRect(414, 178, 5, 188);
		c.fillRect(398, 364, 38, 5);
		glow(c, 416, 160, 90, "#ffe7aeaa");
		c.fillStyle = "#f3dda5";
		c.beginPath();
		c.moveTo(396, 132);
		c.lineTo(436, 132);
		c.lineTo(450, 182);
		c.lineTo(382, 182);
		c.fill();
	},
};

const drawn = new Map<SceneName, HTMLCanvasElement>();

export function scene(name: SceneName): HTMLCanvasElement {
	let canvas = drawn.get(name);
	if (!canvas) {
		canvas = document.createElement("canvas");
		canvas.width = S;
		canvas.height = S;
		const c = canvas.getContext("2d");
		if (c) DRAW[name](c);
		drawn.set(name, canvas);
	}
	return canvas;
}
