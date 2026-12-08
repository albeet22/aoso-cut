// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { getDesktop, type UpdateResult } from "@/desktop/bridge";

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

	if (!desktop) return null;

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

/** Once per launch: a quiet check, and a toast when a new version exists. */
export function UpdateNotifier() {
	useEffect(() => {
		const desktop = getDesktop();
		if (!desktop) return;
		const key = "aoso-update-checked";
		try {
			if (sessionStorage.getItem(key)) return;
			sessionStorage.setItem(key, "1");
		} catch {
			// Ignore: check anyway.
		}
		const timer = setTimeout(async () => {
			const result = await desktop.updates.check();
			if (result.ok && result.available) {
				toast.info(`AOSO CUT ${result.latest} is available`, {
					description: "Open Settings → Updates to install it.",
					duration: 12000,
				});
			}
		}, 5000);
		return () => clearTimeout(timer);
	}, []);
	return null;
}
