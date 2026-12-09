// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Keyboard layouts that feel like other editors, so muscle memory carries
 * over. Each lists keys per action; ./keybindings-store applies them.
 */
import { ACTIONS, getDefaultShortcuts, type TActionWithOptionalArgs } from "@/actions";
import { isShortcutKey, type ShortcutKey } from "@/actions/keybinding";

export interface KeymapPreset {
	id: string;
	name: string;
	hint: string;
	keys: Partial<Record<TActionWithOptionalArgs, string[]>>;
}

/** Keys shared by every layout. */
const COMMON: KeymapPreset["keys"] = {
	"toggle-play": ["space"],
	"frame-step-forward": ["right"],
	"frame-step-backward": ["left"],
	"jump-forward": ["shift+right"],
	"jump-backward": ["shift+left"],
	"goto-start": ["home"],
	"goto-end": ["end"],
	"delete-selected": ["backspace", "delete"],
	"copy-selected": ["ctrl+c"],
	"paste-copied": ["ctrl+v"],
	"select-all": ["ctrl+a"],
	"cancel-interaction": ["escape"],
	undo: ["ctrl+z"],
	redo: ["ctrl+shift+z", "ctrl+y"],
};

export const KEYMAP_PRESETS: KeymapPreset[] = [
	{ id: "aoso", name: "AOSO CUT", hint: "The default keys", keys: {} },
	{
		id: "capcut",
		name: "CapCut style",
		hint: "Ctrl+B splits, Q/W trim, M marks",
		keys: {
			...COMMON,
			split: ["ctrl+b"],
			"split-left": ["q"],
			"split-right": ["w"],
			"toggle-snapping": ["n"],
			"toggle-bookmark": ["m"],
			"duplicate-selected": ["ctrl+d"],
			"seek-forward": ["l"],
			"seek-backward": ["j"],
		},
	},
	{
		id: "premiere",
		name: "Premiere Pro style",
		hint: "J K L, Ctrl+K cuts, S snaps, M marks",
		keys: {
			...COMMON,
			"toggle-play": ["space", "k"],
			"seek-forward": ["l"],
			"seek-backward": ["j"],
			split: ["ctrl+k"],
			"split-left": ["q"],
			"split-right": ["w"],
			"toggle-snapping": ["s"],
			"toggle-bookmark": ["m"],
			"duplicate-selected": ["ctrl+d"],
			"deselect-all": ["ctrl+shift+a"],
		},
	},
	{
		id: "finalcut",
		name: "Final Cut style",
		hint: "J K L, Ctrl+B blades, N snaps, V hides",
		keys: {
			...COMMON,
			"toggle-play": ["space", "k"],
			"seek-forward": ["l"],
			"seek-backward": ["j"],
			split: ["ctrl+b"],
			"toggle-snapping": ["n"],
			"toggle-bookmark": ["m"],
			"toggle-elements-visibility-selected": ["v"],
			"duplicate-selected": ["ctrl+d"],
			"deselect-all": ["ctrl+shift+a"],
		},
	},
	{
		id: "resolve",
		name: "DaVinci Resolve style",
		hint: "J K L, Ctrl+B razor, N snaps, D disables",
		keys: {
			...COMMON,
			"toggle-play": ["space", "k"],
			"seek-forward": ["l"],
			"seek-backward": ["j"],
			split: ["ctrl+b"],
			"toggle-snapping": ["n"],
			"toggle-bookmark": ["m"],
			"toggle-elements-visibility-selected": ["d"],
			"duplicate-selected": ["ctrl+shift+d"],
			"deselect-all": ["ctrl+shift+a"],
		},
	},
];

export function buildPresetKeymap(id: string): Map<ShortcutKey, TActionWithOptionalArgs> {
	const preset = KEYMAP_PRESETS.find((p) => p.id === id);
	if (!preset || Object.keys(preset.keys).length === 0) return getDefaultShortcuts();
	const map = new Map<ShortcutKey, TActionWithOptionalArgs>();
	for (const [action, keys] of Object.entries(preset.keys) as Array<[TActionWithOptionalArgs, string[]]>) {
		for (const key of keys) {
			if (isShortcutKey(key)) map.set(key, action);
		}
	}
	return map;
}

/** Checks a keymap file: only known actions and valid keys get through. */
export function parseKeymapFile(text: string): Map<ShortcutKey, TActionWithOptionalArgs> {
	const data = JSON.parse(text) as unknown;
	const entries =
		data && typeof data === "object" && "keybindings" in data
			? (data as { keybindings: unknown }).keybindings
			: data;
	if (!entries || typeof entries !== "object") throw new Error("This isn't a shortcuts file");
	const map = new Map<ShortcutKey, TActionWithOptionalArgs>();
	for (const [key, action] of Object.entries(entries as Record<string, unknown>)) {
		if (typeof action === "string" && action in ACTIONS && isShortcutKey(key)) {
			map.set(key, action as TActionWithOptionalArgs);
		}
	}
	if (map.size === 0) throw new Error("No shortcuts found in this file");
	return map;
}
