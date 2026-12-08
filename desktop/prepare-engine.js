// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
// Copies the Next.js standalone build into desktop/server, turning every
// symlink into a real copy. A link whose target was not traced into the
// standalone folder is copied from the same place in the repository instead.
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const web = path.join(root, "apps", "web");
const standalone = path.join(web, ".next", "standalone");
const server = path.join(__dirname, "server");

let copied = 0;
let fallbacks = 0;
const missing = [];

function copyEntry(from, to, repoTwin) {
	let stat;
	try {
		stat = fs.statSync(from); // follows links
	} catch {
		// Dangling link: use the same path in the repository.
		if (repoTwin && fs.existsSync(repoTwin)) {
			fallbacks++;
			return copyEntry(repoTwin, to, null);
		}
		missing.push(path.relative(root, from));
		return;
	}
	if (stat.isDirectory()) {
		fs.mkdirSync(to, { recursive: true });
		for (const name of fs.readdirSync(from)) {
			copyEntry(path.join(from, name), path.join(to, name), repoTwin ? path.join(repoTwin, name) : null);
		}
		return;
	}
	fs.mkdirSync(path.dirname(to), { recursive: true });
	fs.copyFileSync(fs.realpathSync(from), to);
	copied++;
}

fs.rmSync(server, { recursive: true, force: true });
copyEntry(standalone, server, root);
copyEntry(path.join(web, ".next", "static"), path.join(server, "apps", "web", ".next", "static"), null);
copyEntry(path.join(web, "public"), path.join(server, "apps", "web", "public"), null);

if (!fs.existsSync(path.join(server, "apps", "web", "server.js"))) {
	console.error("engine missing: server.js was not copied");
	process.exit(1);
}
console.log(`engine ready: ${copied} files, ${fallbacks} links copied from the repository`);
if (missing.length) console.log(`skipped ${missing.length} broken links, e.g. ${missing.slice(0, 5).join(", ")}`);
