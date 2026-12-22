// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { InformationCircleIcon, LanguageSquareIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { LogoMark } from "@/components/logo-mark";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { getLanguage, setLanguage, subscribeLanguage } from "@/i18n/language";
import { APP_VERSION } from "@/site/version";

/** Language, light or dark, and About: the same three lines end every app menu. */
export function PreferenceItems({ onAbout }: { onAbout: () => void }) {
	const { resolvedTheme, setTheme } = useTheme();
	const language = useSyncExternalStore(subscribeLanguage, getLanguage, () => "ar" as const);
	const dark = resolvedTheme !== "light";
	return (
		<>
			<DropdownMenuItem
				onClick={() => setLanguage(language === "ar" ? "en" : "ar")}
				icon={<HugeiconsIcon icon={LanguageSquareIcon} />}
			>
				<span translate="no" data-no-translate>{language === "ar" ? "English" : "العربية"}</span>
			</DropdownMenuItem>
			<DropdownMenuItem
				onClick={() => setTheme(dark ? "light" : "dark")}
				icon={<HugeiconsIcon icon={dark ? Sun03Icon : Moon02Icon} />}
			>
				{dark ? "Light theme" : "Dark theme"}
			</DropdownMenuItem>
			<DropdownMenuItem onClick={onAbout} icon={<HugeiconsIcon icon={InformationCircleIcon} />}>
				About AOSO CUT
			</DropdownMenuItem>
		</>
	);
}

/** Who made the app, its version, and the licences it is shared under. */
export function AboutDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="w-[22rem] max-w-[calc(100vw-2rem)] gap-0 p-0" data-rtl-region data-about>
				<div className="flex items-center gap-4 border-b p-6">
					<LogoMark className="size-11" />
					<div className="flex flex-col">
						<DialogTitle className="text-lg font-semibold">
							<span translate="no" data-no-translate>AOSO CUT</span>
						</DialogTitle>
						<span className="text-muted-foreground text-sm tabular-nums" translate="no" data-no-translate dir="ltr">
							{APP_VERSION}
						</span>
					</div>
				</div>
				<div className="text-muted-foreground flex flex-col gap-2 p-6 text-sm">
					<p className="text-foreground" translate="no" data-no-translate dir="ltr">© 2026 AWS ALRAMMAHI</p>
					<p>Free software under the LGPL-3.0-or-later licence.</p>
					<p>Built on OpenCut, shared under the MIT licence.</p>
				</div>
			</DialogContent>
		</Dialog>
	);
}
