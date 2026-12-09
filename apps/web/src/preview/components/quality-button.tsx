// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { DashboardSpeed02Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	getPreviewQuality,
	getProxyVersion,
	type PreviewQuality,
	setPreviewQuality,
	subscribeToProxies,
} from "@/media/proxy";

const OPTIONS: Array<{ id: PreviewQuality; label: string; hint: string }> = [
	{ id: "auto", label: "Smart", hint: "Light copies of HD and 4K videos" },
	{ id: "fast", label: "Fastest", hint: "Smaller copies for slower PCs" },
	{ id: "original", label: "Original", hint: "Always plays the original files" },
];

/** Preview toolbar: how heavy videos are played while editing. Export is unaffected. */
export function PreviewQualityButton() {
	useSyncExternalStore(subscribeToProxies, getProxyVersion, getProxyVersion);
	const quality = getPreviewQuality();
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="text" size="icon" aria-label="Playback quality" title="Playback quality">
					<HugeiconsIcon icon={DashboardSpeed02Icon} />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-64">
				<DropdownMenuRadioGroup value={quality} onValueChange={(v) => setPreviewQuality(v as PreviewQuality)}>
					{OPTIONS.map((option) => (
						<DropdownMenuRadioItem key={option.id} value={option.id} className="flex flex-col items-start">
							<span>{option.label}</span>
							<span className="text-muted-foreground text-xs">{option.hint}</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
