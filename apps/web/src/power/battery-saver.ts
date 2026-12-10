// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Battery saver: while it is on, the preview uses lighter video copies and
 * draws at most 24 pictures a second. "Auto" turns it on when the battery is
 * under 20% and not charging. Export is never affected.
 */
import { toast } from "sonner";
import { create } from "zustand";
import { setBatterySaverPreview } from "@/media/proxy";

export type SaverMode = "auto" | "on" | "off";
const KEY = "aoso-battery-saver";
const LOW = 0.2;

interface BatteryLike extends EventTarget {
	level: number;
	charging: boolean;
}

interface SaverState {
	mode: SaverMode;
	/** True while the saver is working. */
	active: boolean;
	/** Battery level 0..1 when known. */
	level: number | null;
	charging: boolean | null;
	setMode: (mode: SaverMode) => void;
}

function readMode(): SaverMode {
	try {
		const saved = localStorage.getItem(KEY);
		return saved === "on" || saved === "off" ? saved : "auto";
	} catch {
		return "auto";
	}
}

export const useBatterySaver = create<SaverState>()((set, get) => ({
	mode: typeof window === "undefined" ? "auto" : readMode(),
	active: false,
	level: null,
	charging: null,
	setMode: (mode) => {
		try {
			localStorage.setItem(KEY, mode);
		} catch {
			// Remembered for this session only.
		}
		set({ mode });
		update(get().level, get().charging, false);
	},
}));

function update(level: number | null, charging: boolean | null, announce: boolean): void {
	const { mode, active } = useBatterySaver.getState();
	const low = level !== null && level < LOW && charging === false;
	const next = mode === "on" || (mode === "auto" && low);
	useBatterySaver.setState({ level, charging, active: next });
	setBatterySaverPreview(next);
	if (next && !active && announce && mode === "auto") {
		toast.info("Battery saver is on", {
			description: `Battery ${Math.round((level ?? 0) * 100)}%: the preview is lighter to save power. Export quality is unchanged.`,
			duration: 7000,
		});
	}
}

let started = false;

/** Starts watching the battery (once). */
export function startBatterySaver(): void {
	if (started || typeof navigator === "undefined") return;
	started = true;
	update(null, null, false);
	const getBattery = (navigator as Navigator & { getBattery?: () => Promise<BatteryLike> }).getBattery;
	if (typeof getBattery !== "function") return;
	void getBattery
		.call(navigator)
		.then((battery) => {
			const refresh = () => update(battery.level, battery.charging, true);
			battery.addEventListener("levelchange", refresh);
			battery.addEventListener("chargingchange", refresh);
			refresh();
		})
		.catch(() => {});
}

/** Lowest gap between preview pictures while playing, in ms (0 = no limit). */
export function previewFrameGap(): number {
	return useBatterySaver.getState().active ? 1000 / 24 : 0;
}
