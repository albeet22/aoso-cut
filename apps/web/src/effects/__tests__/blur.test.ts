// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { buildGaussianBlurPasses } from "../definitions/blur";

const directions = (sigmaX: number, sigmaY: number) =>
	buildGaussianBlurPasses({ sigmaX, sigmaY }).map((pass) => (pass.uniforms.u_direction as number[]).join());

test("a blur in one direction has no pass for the other", () => {
	// The shader divides by sigma: a pass with 0 turned the whole clip black.
	expect(directions(20, 0)).toEqual(["1,0"]);
	expect(directions(0, 20)).toEqual(["0,1"]);
	expect(directions(20, 20)).toEqual(["1,0", "0,1"]);
	expect(directions(0, 0)).toEqual([]);
});

test("no pass ever has a sigma of 0", () => {
	for (const sigmaX of [0, 0.0005, 0.01, 5, 60, 300]) {
		for (const sigmaY of [0, 0.0005, 0.01, 5, 60, 300]) {
			for (const pass of buildGaussianBlurPasses({ sigmaX, sigmaY })) expect(pass.uniforms.u_sigma as number).toBeGreaterThan(0);
		}
	}
});
