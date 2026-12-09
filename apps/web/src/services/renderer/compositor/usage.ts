// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The compositor's canvas is also the preview on screen, and on the WebGL
 * fallback the GPU effect helpers draw through the same canvas. Every use
 * bumps this counter so the preview knows to draw its frame again.
 */
let uses = 0;

export function noteCompositorUse(): number {
	uses++;
	return uses;
}

export function compositorUses(): number {
	return uses;
}
