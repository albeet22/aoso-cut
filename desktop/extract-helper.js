// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
// Writes the update helper script embedded in updater.js to a file, for CI.
const fs = require("fs");
const path = require("path");
const source = fs.readFileSync(path.join(__dirname, "updater.js"), "utf8");
const match = source.match(/const HELPER = String\.raw`([\s\S]*?)`;/);
if (!match) throw new Error("HELPER not found in updater.js");
fs.writeFileSync(process.argv[2], "﻿" + match[1], "utf8");
