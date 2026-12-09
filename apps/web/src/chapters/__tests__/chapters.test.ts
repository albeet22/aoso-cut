import { describe, expect, test } from "bun:test";
import { chapterProblems, chaptersFromBookmarks, chaptersText, formatChapterTime } from "../chapters";

describe("youtube chapters", () => {
	test("times", () => {
		expect(formatChapterTime(65, false)).toBe("1:05");
		expect(formatChapterTime(3725, true)).toBe("1:02:05");
	});

	test("bookmarks become chapters with a 0:00 intro", () => {
		const chapters = chaptersFromBookmarks([{ seconds: 95.4, note: "Setup" }, { seconds: 30 }, { seconds: 30.5 }]);
		expect(chapters).toEqual([
			{ start: 0, title: "Intro" },
			{ start: 30, title: "Chapter 1" },
			{ start: 95, title: "Setup" },
		]);
		expect(chaptersText(chapters, 200)).toBe("0:00 Intro\n0:30 Chapter 1\n1:35 Setup");
		expect(chapterProblems(chapters, 200)).toEqual([]);
	});

	test("warns about YouTube's rules", () => {
		expect(chapterProblems([{ start: 0, title: "a" }, { start: 5, title: "b" }], 100)).toEqual(["too-few", "too-short"]);
	});
});
