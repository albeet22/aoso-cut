// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Draws the pictures of a video so that each is whole, whatever happens to the
 * graphics chip meanwhile: one that has holes, or was never finished, is drawn
 * again with a new chip.
 */
import { markWork, type Milestone, mishapCount, takeMoreCare } from "./chip";
import { wasmCompositor } from "./compositor/wasm-compositor";

/** Shown with "Export failed". */
const OUT_OF_GRAPHICS_MEMORY = "The phone ran out of graphics memory. Close other apps or choose a smaller size.";
/** Times the chip may go while the same picture is drawn. */
const MOST_TRIES = 6;

export interface SafeDrawingOptions {
	isCancelled: () => boolean;
	/** The chip is away, or back again. */
	onWaiting: (waiting: boolean) => void;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class SafeDrawing {
	/** Times in a row without a finished picture. */
	private failures = 0;

	constructor(private options: SafeDrawingOptions) {}

	/** Runs `draw` until nothing went missing in it. Ends early, with false, when cancelled. */
	async draw(draw: () => Promise<void>): Promise<boolean> {
		for (;;) {
			const before = mishapCount();
			let problem: unknown = null;
			try {
				await draw();
			} catch (error) {
				problem = error;
			}
			const gone = wasmCompositor.isLost() || mishapCount() !== before || problem instanceof WebAssembly.RuntimeError;
			if (!problem && !gone) return true;
			if (!gone) throw problem;
			if (!(await this.startAgain())) return false;
		}
	}

	/** Marks the work asked for so far; `finished` waits for it and starts again when it was lost. */
	mark(): Milestone {
		return markWork(wasmCompositor.getGl());
	}

	/** A picture came out whole. */
	succeeded(): void {
		this.failures = 0;
	}

	/** Waits for a new chip. False when cancelled meanwhile. */
	async startAgain(): Promise<boolean> {
		if (++this.failures > MOST_TRIES) throw new Error(OUT_OF_GRAPHICS_MEMORY);
		console.warn(`The graphics chip was taken away (${this.failures}); starting again with a new one.`);
		takeMoreCare();
		this.options.onWaiting(true);
		try {
			await wait(500 * (this.failures - 1));
			const reviving = wasmCompositor.revive({ patient: true });
			let answer: boolean | null = null;
			void reviving.then((back) => (answer = back));
			while (answer === null) {
				if (this.options.isCancelled()) return false;
				await Promise.race([reviving, wait(200)]);
			}
			if (!answer) throw new Error(OUT_OF_GRAPHICS_MEMORY);
			return !this.options.isCancelled();
		} finally {
			this.options.onWaiting(false);
		}
	}
}
