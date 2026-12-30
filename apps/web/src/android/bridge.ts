// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The Android app's native helpers (mobile/android, AosoMediaPlugin), reached
 * through the Capacitor bridge. Null in the browser and on Windows.
 */

export interface AosoMedia {
	/** Opens a file in the gallery (or Music, Downloads) to be written in pieces. */
	begin(options: { name: string; mime: string }): Promise<{ id: number; free: number }>;
	/** A piece as base64, where bytes can't be passed (see files.ts). */
	write(options: { id: number; position: number; data: string }): Promise<void>;
	finish(options: { id: number }): Promise<{ where: string }>;
	drop(options: { id: number }): Promise<void>;
	share(options: { id: number }): Promise<void>;
	/** Keeps the app going in the background, with its progress in the notifications. */
	working(options: { on: boolean; title?: string; text?: string; percent?: number }): Promise<void>;
	/** A notification when the app isn't on the screen. */
	announce(options: { title: string; text: string }): Promise<void>;
	askNotifications(): Promise<void>;
	memory(): Promise<{ total: number; free: number; low: boolean }>;
	info(): Promise<{ version: string; sdk: number }>;
	openUrl(options: { url: string }): Promise<void>;
	keepAwake(options: { on: boolean }): Promise<void>;
	/** Gives the phone's own bars the app's colour. */
	look(options: { dark: boolean; color: string }): Promise<void>;
	/** Turns the screen for watching ("full" also hides the phone's bars); tablets turn as they like. */
	hold?(options: { way: "upright" | "sideways"; full: boolean }): Promise<void>;
}

interface CapacitorGlobal {
	isNativePlatform?: () => boolean;
	Plugins?: Record<string, unknown>;
}

export function getCapacitorPlugin<T>(name: string): T | null {
	if (typeof window === "undefined") return null;
	const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
	if (!cap?.isNativePlatform?.()) return null;
	return (cap.Plugins?.[name] as T | undefined) ?? null;
}

export function getAndroid(): AosoMedia | null {
	return getCapacitorPlugin<AosoMedia>("AosoMedia");
}
