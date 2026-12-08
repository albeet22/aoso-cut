// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
// electron-builder's extraResources filter drops dot-folders such as
// node_modules/.bun, which breaks the bundled engine. Copy the engine in
// manually after packing, then flatten its dependencies so Node can resolve
// them from the real (non-symlinked) copies.
const fs = require("fs");
const path = require("path");

function hoist(modulesRoot) {
  const bun = path.join(modulesRoot, ".bun");
  if (!fs.existsSync(bun)) return 0;
  let copied = 0;
  const copyIfMissing = (from, to) => {
    if (fs.existsSync(to)) return;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true, dereference: true });
    copied++;
  };
  for (const entry of fs.readdirSync(bun, { withFileTypes: true })) {
    if (!entry.isDirectory() || /16\.2\.4/.test(entry.name)) continue;
    const nm = path.join(bun, entry.name, "node_modules");
    if (!fs.existsSync(nm)) continue;
    for (const dep of fs.readdirSync(nm, { withFileTypes: true })) {
      if (!dep.isDirectory()) continue;
      if (dep.name.startsWith("@")) {
        for (const sub of fs.readdirSync(path.join(nm, dep.name))) {
          copyIfMissing(
            path.join(nm, dep.name, sub),
            path.join(modulesRoot, dep.name, sub),
          );
        }
      } else {
        copyIfMissing(path.join(nm, dep.name), path.join(modulesRoot, dep.name));
      }
    }
  }
  return copied;
}

exports.default = async function afterPack(context) {
  const src = path.join(context.packager.projectDir, "server");
  const dest = path.join(context.appOutDir, "resources", "server");
  if (!fs.existsSync(path.join(src, "apps", "web", "server.js"))) {
    throw new Error("Engine folder is missing: " + src);
  }
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true, dereference: true });
  const n = hoist(path.join(dest, "node_modules"));
  console.log("  • engine copied to " + dest + " (flattened " + n + " packages)");
};
