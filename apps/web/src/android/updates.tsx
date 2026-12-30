// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { Button } from "@/components/ui/button";
import { getAndroid } from "./bridge";

const REPO = "albeet22/aoso-cut";
export const APK_URL = `https://github.com/${REPO}/releases/latest/download/AOSO-CUT.apk`;

/** -1, 0 or 1, comparing dotted versions ("1.9.0" vs "1.10.0"). */
export function compareVersions(a: string, b: string): number {
	const pa = a.replace(/^v/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
	const pb = b.replace(/^v/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d !== 0) return d > 0 ? 1 : -1;
	}
	return 0;
}

export async function latestAndroidRelease(): Promise<{ version: string; hasApk: boolean } | null> {
	const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
	if (!res.ok) return null;
	const release = (await res.json()) as { tag_name?: string; assets?: Array<{ name: string }> };
	return {
		version: String(release.tag_name ?? "").replace(/^v/, ""),
		hasApk: (release.assets ?? []).some((a) => a.name === "AOSO-CUT.apk"),
	};
}

/** Settings → Updates in the Android app: the new APK opens in the browser to install. */
export function AndroidUpdatesSection() {
	const media = getAndroid();
	const [version, setVersion] = useState<string | null>(null);
	const [latest, setLatest] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		void media?.info().then((info) => setVersion(info.version)).catch(() => {});
	}, [media]);

	if (!media) return null;

	const check = async () => {
		setBusy(true);
		try {
			const release = await latestAndroidRelease();
			if (!release) throw new Error("GitHub did not answer");
			setLatest(release.hasApk ? release.version : null);
			if (!release.hasApk || !version || compareVersions(release.version, version) <= 0) toast.success("You have the latest version");
		} catch (error) {
			toast.error("Couldn't check for updates", { description: error instanceof Error ? error.message : String(error) });
		} finally {
			setBusy(false);
		}
	};

	const available = Boolean(latest && version && compareVersions(latest, version) > 0);

	return (
		<Section collapsible sectionKey="app-updates">
			<SectionHeader>
				<SectionTitle>Updates</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					{version && <p className="text-sm" dir="ltr">{`AOSO CUT ${version} (Android)`}</p>}
					{available ? (
						<>
							<p className="text-sm">{`New version ${latest} is ready`}</p>
							<Button size="sm" onClick={() => void media.openUrl({ url: APK_URL })}>
								{`Download ${latest}`}
							</Button>
							<p className="text-muted-foreground text-xs">
								Open the downloaded file to install it over this version. Your projects stay.
							</p>
						</>
					) : (
						<Button size="sm" variant="outline" disabled={busy} onClick={() => void check()}>
							{busy ? "Checking…" : "Check for updates"}
						</Button>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}
