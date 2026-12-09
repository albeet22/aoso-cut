import { describe, expect, test } from "bun:test";
import { ACTIONS } from "@/actions";
import { isShortcutKey } from "@/actions/keybinding";
import { buildPresetKeymap, KEYMAP_PRESETS, parseKeymapFile } from "@/actions/keymap-presets";

describe("keymap presets", () => {
	test("every preset uses real actions and valid keys, one action per key", () => {
		for (const preset of KEYMAP_PRESETS) {
			const seen = new Set<string>();
			for (const [action, keys] of Object.entries(preset.keys)) {
				expect(action in ACTIONS).toBe(true);
				for (const key of keys ?? []) {
					expect(isShortcutKey(key)).toBe(true);
					expect(seen.has(key)).toBe(false);
					seen.add(key);
				}
			}
			expect(buildPresetKeymap(preset.id).size).toBeGreaterThan(10);
		}
		expect(buildPresetKeymap("premiere").get("ctrl+k")).toBe("split");
	});

	test("keymap files: only valid entries survive", () => {
		const map = parseKeymapFile(JSON.stringify({ keybindings: { "ctrl+b": "split", nonsense: "split", x: "not-an-action" } }));
		expect([...map]).toEqual([["ctrl+b", "split"]]);
		expect(() => parseKeymapFile("{}")).toThrow();
	});
});
