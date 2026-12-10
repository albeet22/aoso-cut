// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Where this build runs. The Android app is a static export packed inside
 * the app (no server), so pages that need a project id get it from the
 * address (?id=) instead of the path.
 */
export const IS_ANDROID_APP = process.env.NEXT_PUBLIC_AOSO_TARGET === "android";

/** The editor's address for a project. */
export function editorHref(projectId: string): string {
	return IS_ANDROID_APP ? `/editor/local/?id=${encodeURIComponent(projectId)}` : `/editor/${projectId}`;
}

/** The project list's address. */
export const PROJECTS_HREF = IS_ANDROID_APP ? "/projects/" : "/projects";
