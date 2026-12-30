// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useTheme } from "next-themes";
import { useEffect } from "react";
import { getAndroid, getCapacitorPlugin } from "./bridge";

/** The app's background in each theme (app/globals.css). */
const BACKGROUND = { dark: "#1D1D1C", light: "#F4F4F2" };

/** The phone's own bars take the app's colours, whatever theme the phone has. */
export function PhoneBars() {
	const { resolvedTheme } = useTheme();
	useEffect(() => {
		const android = getAndroid();
		if (!android) return;
		const dark = resolvedTheme !== "light";
		const apply = async () => {
			// The shell keeps this choice when the phone is turned; then the colours are given again.
			await getCapacitorPlugin<{ setStyle(options: { style: string }): Promise<void> }>("SystemBars")
				?.setStyle({ style: dark ? "DARK" : "LIGHT" })
				.catch(() => {});
			await android.look({ dark, color: dark ? BACKGROUND.dark : BACKGROUND.light }).catch(() => {});
		};
		void apply();
		window.addEventListener("orientationchange", apply);
		return () => window.removeEventListener("orientationchange", apply);
	}, [resolvedTheme]);
	return null;
}
