// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { getAndroid } from "@/android/bridge";
import { AndroidUpdatesSection, APK_URL, compareVersions, latestAndroidRelease } from "@/android/updates";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { getDesktop, type UpdateResult } from "@/desktop/bridge";
import { EditorCore } from "@/core";

const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new";

/** Check for and install new versions from GitHub (Windows app only). */
export function UpdatesSection() {
	const desktop = getDesktop();
	const [version, setVersion] = useState<string | null>(null);
	const [hasToken, setHasToken] = useState(false);
	const [token, setToken] = useState("");
	const [result, setResult] = useState<UpdateResult | null>(null);
	const [busy, setBusy] = useState<"check" | "install" | null>(null);
	const [progress, setProgress] = useState(0);

	useEffect(() => {
		if (!desktop) return;
		void desktop.updates.status().then((status) => {
			setVersion(status.version ?? null);
			setHasToken(Boolean(status.hasToken));
		});
		return desktop.updates.onProgress(setProgress);
	}, [desktop]);

	if (!desktop) return <AndroidUpdatesSection />;

	const check = async () => {
		setBusy("check");
		const next = await desktop.updates.check();
		setResult(next);
		setBusy(null);
		if (!next.ok && next.error !== "needs-token") {
			toast.error("Couldn't check for updates", { description: next.error });
		}
	};

	const saveToken = async () => {
		const saved = await desktop.updates.setToken(token);
		if (!saved.ok) {
			toast.error("Token not saved", { description: saved.error });
			return;
		}
		setToken("");
		setHasToken(true);
		toast.success("Token saved securely");
		void check();
	};

	const install = async () => {
		setBusy("install");
		setProgress(0);
		const done = await desktop.updates.install();
		if (!done.ok) {
			setBusy(null);
			toast.error("Update failed", { description: done.error });
			return;
		}
		if (done.ready && desktop.updates.restart) {
			// Save the open project fully before the app closes for the update.
			try {
				await saveOpenProject();
			} catch (error) {
				setBusy(null);
				toast.error("Couldn't save the project, so the update waits", {
					description: error instanceof Error ? error.message : String(error),
				});
				return;
			}
			toast.success("Installing the update… AOSO CUT will reopen here by itself.");
			const restarted = await desktop.updates.restart({ url: window.location.href });
			if (!restarted.ok) {
				setBusy(null);
				toast.error("Update failed", { description: restarted.error });
			}
			return;
		}
		toast.success("Installing the update… AOSO CUT will reopen by itself.");
	};

	return (
		<Section collapsible sectionKey="app-updates">
			<SectionHeader>
				<SectionTitle>Updates</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					{version && (
						<p className="text-sm" dir="ltr">
							{`AOSO CUT ${version}`}
						</p>
					)}
					{!hasToken && result && !result.ok && result.error === "needs-token" ? (
						<>
							<p className="text-muted-foreground text-xs">
								The update repository is private. Create a token with read-only access to it (Contents:
								Read) and paste it here once.
							</p>
							<a href={TOKEN_URL} target="_blank" rel="noreferrer" className="text-primary text-xs underline">
								Create a token on GitHub
							</a>
							<Input
								type="password"
								autoComplete="off"
								placeholder="github_pat_…"
								value={token}
								onChange={(event) => setToken(event.target.value)}
								data-no-translate
							/>
							<Button size="sm" disabled={!token.trim()} onClick={saveToken}>
								Save token
							</Button>
						</>
					) : (
						<>
							{result?.ok && (
								<p className="text-sm">
									{result.available ? `New version ${result.latest} is ready` : "You have the latest version"}
								</p>
							)}
							{result?.ok && result.available ? (
								<Button size="sm" disabled={busy !== null} onClick={install}>
									{busy === "install"
										? `Downloading… ${Math.round(progress * 100)}%`
										: `Update to ${result.latest}`}
								</Button>
							) : (
								<Button size="sm" variant="outline" disabled={busy !== null} onClick={check}>
									{busy === "check" ? "Checking…" : "Check for updates"}
								</Button>
							)}
							{hasToken && (
								<button
									type="button"
									className="text-muted-foreground self-start text-xs underline"
									onClick={async () => {
										await desktop.updates.setToken("");
										setHasToken(false);
										setResult(null);
									}}
								>
									Remove token
								</button>
							)}
						</>
					)}
				</div>
			</SectionContent>
		</Section>
	);
}

/** Saves the open project and waits until nothing is left to save. */
async function saveOpenProject(): Promise<void> {
	const editor = EditorCore.getInstance();
	if (!editor.project.getActiveOrNull()) return;
	await editor.save.flush();
	const deadline = Date.now() + 20_000;
	while (editor.save.getIsDirty()) {
		if (Date.now() > deadline) throw new Error("Saving took too long");
		await new Promise((resolve) => setTimeout(resolve, 100));
		if (!editor.save.getIsDirty()) break;
		await editor.save.flush();
	}
}

/** Once per launch: a quiet check, and a toast when a new version exists. */
export function UpdateNotifier() {
	useEffect(() => {
		const desktop = getDesktop();
		const android = getAndroid();
		if (!desktop && !android) return;
		const key = "aoso-update-checked";
		try {
			if (sessionStorage.getItem(key)) return;
			sessionStorage.setItem(key, "1");
		} catch {
			// Ignore: check anyway.
		}
		let timer: ReturnType<typeof setTimeout>;
		const lookForUpdate = async () => {
			// Not over the video of someone at work: when they are back at their projects.
			if (window.location.pathname.includes("/editor")) {
				timer = setTimeout(lookForUpdate, 5000);
				return;
			}
			if (!desktop) {
				const [release, info] = await Promise.all([latestAndroidRelease().catch(() => null), android?.info().catch(() => null)]);
				if (release?.hasApk && info && compareVersions(release.version, info.version) > 0) {
					toast.info(`AOSO CUT ${release.version} is available`, {
						description: "Open the downloaded file to install it over this version. Your projects stay.",
						duration: 15000,
						action: { label: "Download", onClick: () => void android?.openUrl({ url: APK_URL }) },
					});
				}
				return;
			}
			const result = await desktop.updates.check();
			if (result.ok && result.available) {
				toast.info(`AOSO CUT ${result.latest} is available`, {
					description: "You can install it from Updates in Settings.",
					duration: 12000,
				});
			}
		};
		timer = setTimeout(lookForUpdate, 5000);
		return () => clearTimeout(timer);
	}, []);
	return null;
}
