// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useSyncExternalStore } from "react";
import { getLanguage, setLanguage, subscribeLanguage } from "./language";
import { cn } from "@/utils/ui";

/** العربية / English toggle. Its own labels are never translated. */
export function LanguageSwitch({ className }: { className?: string }) {
	const language = useSyncExternalStore(subscribeLanguage, getLanguage, () => "ar" as const);
	return (
		<div
			data-no-translate
			className={cn("bg-muted inline-flex rounded-md border p-0.5 text-xs", className)}
			role="group"
			aria-label="Language"
		>
			{(
				[
					["ar", "العربية"],
					["en", "English"],
				] as const
			).map(([value, label]) => (
				<button
					key={value}
					type="button"
					onClick={() => setLanguage(value)}
					aria-pressed={language === value}
					className={cn(
						"rounded px-2 py-1 transition-colors",
						language === value ? "bg-background shadow-sm" : "text-muted-foreground",
					)}
				>
					{label}
				</button>
			))}
		</div>
	);
}
