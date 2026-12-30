// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Making a video on a phone goes on when another app is opened or the screen
 * turns off: the app says it is working (ExportService) and shows how far it
 * is in the notifications.
 */
import { getLanguage } from "@/i18n/language";
import { translateString } from "@/i18n/translate-dom";
import { getAndroid } from "./bridge";

/** The notification is changed at most this often. */
const UPDATE_MS = 1000;

/** Nested: several videos in a row are one piece of work. */
let depth = 0;
let shownAt = 0;
let shownPercent = -1;

const say = (text: string) => (getLanguage() === "ar" ? translateString(text) : null) ?? text;

function show(percent: number): void {
	const android = getAndroid();
	if (!android) return;
	shownAt = performance.now();
	shownPercent = percent;
	void android.working({ on: true, title: say("Making your video"), text: `${percent}%`, percent }).catch(() => {});
}

export function beginWork(): () => void {
	depth++;
	if (depth === 1) {
		const android = getAndroid();
		void android?.askNotifications().catch(() => {});
		show(0);
	}
	let ended = false;
	return () => {
		if (ended) return;
		ended = true;
		depth--;
		if (depth === 0) void getAndroid()?.working({ on: false }).catch(() => {});
	};
}

export function reportWork(progress: number): void {
	const percent = Math.floor(progress * 100);
	if (depth === 0 || percent === shownPercent || performance.now() - shownAt < UPDATE_MS) return;
	show(percent);
}

/** Tells the outcome in a notification, when the app isn't on the screen. */
export function announceWork(title: string, text: string): void {
	void getAndroid()?.announce({ title: say(title), text: say(text) }).catch(() => {});
}
