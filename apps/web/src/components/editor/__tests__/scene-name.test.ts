import { expect, test } from "bun:test";
import { nextSceneName } from "@/components/editor/scenes-menu";

test("a new scene gets the next free number", () => {
	expect(nextSceneName(["Main scene"], "Scene")).toBe("Scene 2");
	expect(nextSceneName(["Main scene", "Scene 2"], "Scene")).toBe("Scene 3");
	expect(nextSceneName(["Main scene", "Scene 3"], "Scene")).toBe("Scene 4");
	expect(nextSceneName(["Main scene"], "المشهد")).toBe("المشهد 2");
});
