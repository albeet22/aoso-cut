import { describe, expect, test } from "bun:test";
import {
	getHighestImportedVideoFps,
	getRaisedProjectFpsForImportedMedia,
	paceOf,
	usualRateFor,
} from "@/fps/utils";

describe("the rate for a project with a phone's video", () => {
	const rate = (fps: number) => {
		const { numerator, denominator } = usualRateFor(fps);
		return numerator / denominator;
	};
	test("is one videos are made at", () => {
		expect([29, 29.6, 28.7, 31].map(rate)).toEqual([30, 30, 30, 30]);
		expect([24, 25, 50, 59, 60].map(rate)).toEqual([24, 25, 50, 60, 60]);
		expect(rate(30_000 / 1_001)).toBeCloseTo(29.97);
	});
	test("slow motion and a dark room don't change it", () => {
		expect([120, 240, 960].map(rate)).toEqual([60, 60, 60]);
		expect([8, 15, 20].map(rate)).toEqual([30, 30, 30]);
	});
	test("the pace is the usual step, not the average", () => {
		const times = Array.from({ length: 60 }, (_, i) => i / 30).filter((_, i) => i % 7 !== 3);
		expect(paceOf(times.reverse())).toBeCloseTo(30);
		expect(paceOf([0, 1])).toBeNull();
	});
});

describe("getHighestImportedVideoFps", () => {
	test("returns the highest valid video fps", () => {
		expect(
			getHighestImportedVideoFps({
				mediaAssets: [
					{ type: "audio" },
					{ type: "video", fps: 30 },
					{ type: "image", fps: 120 },
					{ type: "video", fps: 60 },
				],
			}),
		).toBe(60);
	});

	test("ignores missing and invalid fps values", () => {
		expect(
			getHighestImportedVideoFps({
				mediaAssets: [
					{ type: "video" },
					{ type: "video", fps: 0 },
					{ type: "video", fps: -10 },
					{ type: "audio", fps: 120 },
				],
			}),
		).toBeNull();
	});
});

describe("getRaisedProjectFpsForImportedMedia", () => {
	test("raises the project fps to match a higher-fps import", () => {
		expect(
			getRaisedProjectFpsForImportedMedia({
				currentFps: { numerator: 30, denominator: 1 },
				importedAssets: [{ type: "video", fps: 60 }],
			}),
		).toEqual({ numerator: 60, denominator: 1 });
	});

	test("does not lower the project fps for lower-fps imports", () => {
		expect(
			getRaisedProjectFpsForImportedMedia({
				currentFps: { numerator: 60, denominator: 1 },
				importedAssets: [{ type: "video", fps: 10 }],
			}),
		).toBeNull();
	});

	test("ignores non-video imports", () => {
		expect(
			getRaisedProjectFpsForImportedMedia({
				currentFps: { numerator: 30, denominator: 1 },
				importedAssets: [
					{ type: "image", fps: 60 },
					{ type: "audio", fps: 120 },
				],
			}),
		).toBeNull();
	});
});
