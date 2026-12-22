// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { cn } from "@/utils/ui";
import {
	clearProxies,
	getPreviewQuality,
	getProxyStorage,
	getProxyVersion,
	type PreviewQuality,
	setPreviewQuality,
	subscribeToProxies,
} from "@/media/proxy";
import { type SaverMode, useBatterySaver } from "@/power/battery-saver";

const OPTIONS: Array<{ id: PreviewQuality; label: string; hint: string }> = [
	{ id: "auto", label: "Smart", hint: "Light 720p copies of HD and 4K videos" },
	{ id: "fast", label: "Fastest", hint: "Smaller 540p copies for slower PCs" },
	{ id: "original", label: "Original", hint: "Always plays the original files" },
];

function formatSize(bytes: number): string {
	if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
	return `${Math.max(0, Math.round(bytes / 1024 ** 2))} MB`;
}

/** Preview speed: how heavy videos are optimised, and the space it uses. */
export function PreviewQualitySection() {
	const version = useSyncExternalStore(subscribeToProxies, getProxyVersion, () => 0);
	const [storage, setStorage] = useState<{ count: number; bytes: number } | null>(null);
	const current = getPreviewQuality();

	useEffect(() => {
		let cancelled = false;
		void getProxyStorage().then((value) => {
			if (!cancelled) setStorage(value);
		});
		return () => {
			cancelled = true;
		};
	}, [version]);

	return (
		<Section collapsible sectionKey="preview-quality">
			<SectionHeader>
				<SectionTitle>Preview speed</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					<div className="grid grid-cols-3 gap-1.5">
						{OPTIONS.map((option) => (
							<button
								key={option.id}
								type="button"
								aria-pressed={current === option.id}
								title={option.hint}
								onClick={() => setPreviewQuality(option.id)}
								className={cn(
									"rounded-md border px-1 py-1.5 text-xs",
									current === option.id
										? "border-transparent bg-foreground text-background font-medium"
										: "border-transparent bg-accent hover:bg-muted",
								)}
							>
								{option.label}
							</button>
						))}
					</div>
					<p className="text-muted-foreground text-xs">
						{`${OPTIONS.find((option) => option.id === current)?.hint}. Export always uses the originals.`}
					</p>
					<BatterySaverRow />
					{storage && storage.count > 0 && (
						<div className="flex items-center justify-between gap-2">
							<span className="text-xs" dir="ltr">
								{`${storage.count} optimized, ${formatSize(storage.bytes)}`}
							</span>
							<Button
								variant="outline"
								size="sm"
								onClick={async () => {
									const removed = await clearProxies();
									toast.success(`Deleted ${removed} optimized copies`);
								}}
							>
								Free up space
							</Button>
						</div>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}

const SAVER_OPTIONS: Array<{ id: SaverMode; label: string }> = [
	{ id: "auto", label: "Auto" },
	{ id: "on", label: "On" },
	{ id: "off", label: "Off" },
];

/** Battery saver: Auto turns on under 20% battery when not charging. */
function BatterySaverRow() {
	const { mode, active, level, setMode } = useBatterySaver();
	return (
		<div className="flex flex-col gap-1.5 border-t pt-3" data-battery-saver>
			<div className="flex items-center justify-between gap-2">
				<span className="text-xs font-medium">Battery saver</span>
				{level !== null && (
					<span className={cn("text-xs", active ? "text-amber-500" : "text-muted-foreground")} dir="ltr">
						{`${Math.round(level * 100)}%`}
					</span>
				)}
			</div>
			<div className="grid grid-cols-3 gap-1.5">
				{SAVER_OPTIONS.map((option) => (
					<button
						key={option.id}
						type="button"
						aria-pressed={mode === option.id}
						onClick={() => setMode(option.id)}
						className={cn(
							"rounded-md border px-1 py-1.5 text-xs",
							mode === option.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
						)}
					>
						{option.label}
					</button>
				))}
			</div>
			<p className="text-muted-foreground text-xs">
				{active
					? "Working now: lighter preview, up to 24 frames a second. Export is unchanged."
					: "Auto turns on when the battery is under 20% and not charging."}
			</p>
		</div>
	);
}
