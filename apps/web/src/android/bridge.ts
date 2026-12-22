// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The Android app's native helpers (mobile/android, AosoMediaPlugin), reached
 * through the Capacitor bridge. Null in the browser and on Windows.
 */

export interface AosoMedia {
	begin(options: { name: string }): Promise<{ name: string }>;
	append(options: { name: string; data: string }): Promise<void>;
	saveToGallery(options: { name: string; mime: string }): Promise<{ where: string }>;
	share(options: { name: string; mime: string }): Promise<void>;
	clear(): Promise<void>;
	info(): Promise<{ version: string; sdk: number }>;
	openUrl(options: { url: string }): Promise<void>;
	keepAwake(options: { on: boolean }): Promise<void>;
	/** Turns the screen for watching ("full" also hides the phone's bars); tablets turn as they like. */
	hold?(options: { way: "upright" | "sideways"; full: boolean }): Promise<void>;
}

interface CapacitorGlobal {
	isNativePlatform?: () => boolean;
	Plugins?: Record<string, unknown>;
}

export function getAndroid(): AosoMedia | null {
	if (typeof window === "undefined") return null;
	const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
	if (!cap?.isNativePlatform?.()) return null;
	return (cap.Plugins?.AosoMedia as AosoMedia | undefined) ?? null;
}
