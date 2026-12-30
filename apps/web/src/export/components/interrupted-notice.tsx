// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { takeInterruptedExport } from "@/export/interrupted";

/** Says why, when the phone closed the app in the middle of an export. */
export function InterruptedNotice() {
	useEffect(() => {
		if (!takeInterruptedExport()) return;
		// The messages' own place is mounted after this one.
		const id = setTimeout(
			() =>
				toast.warning("The last export was cut short", {
					description: "The phone closed AOSO CUT, usually because its memory ran out. Close other apps, or choose a smaller size.",
					duration: 20000,
				}),
			500,
		);
		return () => clearTimeout(id);
	}, []);
	return null;
}
