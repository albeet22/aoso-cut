// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import EditorClient from "./editor-client";

/** "local" is the one page the Android app ships; it reads the project id from ?id=. */
export function generateStaticParams() {
	return [{ project_id: "local" }];
}

export default function EditorPage() {
	return <EditorClient />;
}
