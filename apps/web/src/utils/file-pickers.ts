// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The browser's save and folder dialogs, where they really work. Newer
 * Android WebViews list showSaveFilePicker but can't show it (it fails or is
 * cancelled at once), which made Export do nothing on some phones. In the
 * Android app files go to the gallery through the app instead (android/save.ts).
 */
import { getAndroid } from "@/android/bridge";

export function savePicker<T>(): T | undefined {
	if (typeof window === "undefined" || getAndroid()) return undefined;
	return (window as unknown as { showSaveFilePicker?: T }).showSaveFilePicker;
}

export function folderPicker<T>(): T | undefined {
	if (typeof window === "undefined" || getAndroid()) return undefined;
	return (window as unknown as { showDirectoryPicker?: T }).showDirectoryPicker;
}
