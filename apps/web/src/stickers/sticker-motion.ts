// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { create } from "zustand";
import type { ClipMotion } from "@/motion/definitions";

/** "Animate" in the Stickers panel: the movement new stickers get (remembered). */
export const STICKER_MOTIONS: Array<{ id: string; label: string; loop: string | null }> = [
	{ id: "none", label: "Still", loop: null },
	{ id: "bounce", label: "Bounce", loop: "loop-bounce" },
	{ id: "pulse", label: "Pulse", loop: "loop-pulse" },
	{ id: "swing", label: "Swing", loop: "loop-swing" },
	{ id: "float", label: "Float", loop: "loop-float" },
	{ id: "jelly", label: "Jelly", loop: "loop-jelly" },
	{ id: "wobble", label: "Wobble", loop: "loop-wobble" },
	{ id: "spin", label: "Spin", loop: "loop-spin" },
	{ id: "shake", label: "Shake", loop: "loop-shake" },
	{ id: "heartbeat", label: "Heartbeat", loop: "loop-heartbeat" },
];

const KEY = "aoso-sticker-motion";

function read(): string {
	try {
		return localStorage.getItem(KEY) ?? "none";
	} catch {
		return "none";
	}
}

export const useStickerMotion = create<{ id: string; set: (id: string) => void }>()((set) => ({
	id: typeof window === "undefined" ? "none" : read(),
	set: (id) => {
		try {
			localStorage.setItem(KEY, id);
		} catch {
			// Remembering is optional.
		}
		set({ id });
	},
}));

/** The motion for a new sticker: pops in, then keeps moving. */
export function stickerMotion(id: string): ClipMotion | undefined {
	const loop = STICKER_MOTIONS.find((m) => m.id === id)?.loop;
	if (!loop) return undefined;
	return { in: { type: "in-pop", duration: 0.35 }, loop: { type: loop, speed: 1 } };
}
