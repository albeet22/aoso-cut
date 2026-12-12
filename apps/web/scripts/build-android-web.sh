#!/usr/bin/env bash
# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
#
# Builds the editor as static files for the Android app (apps/web/out).
# Pages that need a server (API routes, blog, feeds) are set aside during the
# build and put back afterwards; the start page goes straight to the projects.
set -euo pipefail
cd "$(dirname "$0")/.."

ASIDE="$(mktemp -d)"
MOVED=()
restore() {
	for path in "${MOVED[@]}"; do
		rm -rf "src/app/$path"
		mkdir -p "$(dirname "src/app/$path")"
		mv "$ASIDE/$path" "src/app/$path"
	done
	rm -rf "$ASIDE"
}
trap restore EXIT

for path in api rss.xml blog changelog contributors roadmap sponsors brand sitemap.ts robots.ts page.tsx; do
	if [ -e "src/app/$path" ]; then
		mkdir -p "$(dirname "$ASIDE/$path")"
		mv "src/app/$path" "$ASIDE/$path"
		MOVED+=("$path")
	fi
done

# The app opens on the project list.
cat > src/app/page.tsx <<'EOF'
"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Start() {
	const router = useRouter();
	useEffect(() => router.replace("/projects/"), [router]);
	return null;
}
EOF

rm -rf out
# The speech worker is compiled separately (the page bundler leaves workers as raw files).
bun run build:workers
NEXT_PUBLIC_AOSO_TARGET=android NEXT_TELEMETRY_DISABLED=1 "${NEXT_BIN:-./node_modules/.bin/next}" build
rm -f src/app/page.tsx
echo "Static app in $(pwd)/out ($(du -sh out | cut -f1))"
