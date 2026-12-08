// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Bun has no WebAssembly ESM integration, so `import * as wasm from "x.wasm"`
 * (wasm-bindgen's bundler output, used by opencut-wasm) doesn't work in tests.
 * This plugin instantiates such modules, wiring their imports to the JS glue.
 */
import { plugin } from "bun";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

plugin({
	name: "wasm-esm",
	setup(build) {
		build.onLoad({ filter: /\.wasm$/ }, async ({ path }) => {
			const module = await WebAssembly.compile(await readFile(path));
			const imports: WebAssembly.Imports = {};
			for (const { module: specifier } of WebAssembly.Module.imports(module)) {
				if (imports[specifier]) continue;
				const target = specifier.startsWith(".")
					? resolve(dirname(path), specifier)
					: specifier;
				imports[specifier] = (await import(target)) as WebAssembly.ModuleImports;
			}
			const instance = await WebAssembly.instantiate(module, imports);
			return { exports: instance.exports as Record<string, unknown>, loader: "object" };
		});
	},
});
