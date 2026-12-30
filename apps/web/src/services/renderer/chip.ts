// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * What everything that draws has to know about the graphics chip.
 *
 * On a phone it is small, shared with the whole system, and can be taken away at
 * any moment: when memory runs out, or when one drawing keeps it busy for so long
 * that the system thinks it is stuck. So long work is handed over in pieces, no
 * more is asked of it before it has done what it has, and whoever finds it gone
 * says so here, for the picture to be drawn again.
 */
type GL = WebGL2RenderingContext;

let mishaps = 0;
let care = 0;
const forgetters = new Set<() => void>();

/** Call when something wasn't drawn because the chip was gone. */
export function noteMishap(): void {
	mishaps++;
}

/** Goes up when a picture may have holes in it. */
export function mishapCount(): number {
	return mishaps;
}

/** Looks at a picture handed over in one piece: some tenths of a second for a slow phone. */
const LOOKS_AT_ONCE = 50e6;
const MOST_CARE = 3;

/** After a mishap: smaller pieces, and fewer looks where that hardly shows. */
export function takeMoreCare(): void {
	care = Math.min(MOST_CARE, care + 1);
}

export function careTaken(): number {
	return care;
}

/** In how many pieces a drawing of this size is handed over. */
export function piecesFor({ width, height, looks }: { width: number; height: number; looks: number }): number {
	return Math.min(height, Math.max(1, Math.ceil((width * height * looks * 2 ** care) / LOOKS_AT_ONCE)));
}

/** Draws the four corners in `gl`'s buffer over the whole of the target, piece by piece. */
export function drawInPieces(gl: GL, size: { width: number; height: number; looks: number }): void {
	const { width, height } = size;
	const pieces = piecesFor(size);
	if (pieces === 1) {
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		return;
	}
	gl.enable(gl.SCISSOR_TEST);
	for (let i = 0; i < pieces; i++) {
		const from = Math.round((height * i) / pieces);
		gl.scissor(0, from, width, Math.round((height * (i + 1)) / pieces) - from);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		gl.flush();
	}
	gl.disable(gl.SCISSOR_TEST);
}

/** Pictures kept on the chip go with it: `forget` is called when there is a new one. */
export function onNewChip(forget: () => void): void {
	forgetters.add(forget);
}

export function forgetPictures(): void {
	for (const forget of forgetters) forget();
}

/** A WeakMap for pictures on the chip: empty again when there is a new one. */
export class ChipMap<K extends object, V> {
	private map = new WeakMap<K, V>();

	constructor() {
		onNewChip(() => {
			this.map = new WeakMap();
		});
	}

	get(key: K): V | undefined {
		return this.map.get(key);
	}

	set(key: K, value: V): void {
		this.map.set(key, value);
	}
}

let turnChannel: MessageChannel | null = null;
/** Lets waiting events (taps, painting) run. A timer would wait at least 4 ms each time. */
export function nextTurn(): Promise<void> {
	turnChannel ??= new MessageChannel();
	const { port1, port2 } = turnChannel;
	return new Promise((resolve) => {
		port1.onmessage = () => resolve();
		port2.postMessage(null);
	});
}

/** A chip that doesn't finish a picture in this time never will. */
const STUCK_MS = 90_000;

/** A mark in the chip's work; `reached` tells when it has got there. */
export interface Milestone {
	/** The way to the chip that did the work. */
	gl: GL | null;
	/** False when the chip was taken away before. */
	reached: () => Promise<boolean>;
}

/** Marks everything asked of the chip so far. */
export function markWork(gl: GL | null): Milestone {
	const sync = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? null;
	if (!gl || !sync) return { gl, reached: async () => !gl?.isContextLost() };
	gl.flush();
	return {
		gl,
		reached: async () => {
			const start = performance.now();
			for (let i = 0; ; i++) {
				// It only answers anew after events have had their turn.
				await nextTurn();
				if (gl.isContextLost()) return false;
				if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) {
					gl.deleteSync(sync);
					return true;
				}
				const waited = performance.now() - start;
				if (waited > STUCK_MS) return false;
				if (i > 20 && document.visibilityState === "visible") await new Promise((resolve) => setTimeout(resolve, Math.min(20, waited / 10)));
			}
		},
	};
}
