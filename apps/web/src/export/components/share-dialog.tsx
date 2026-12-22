// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { getDesktop } from "@/desktop/bridge";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";

export interface SharedFile {
	name: string;
	/** Known in the Windows app when it saved the file. */
	path?: string;
}

interface ShareState {
	file: SharedFile | null;
	open: (file: SharedFile) => void;
	close: () => void;
}

export const useShare = create<ShareState>()((set) => ({
	file: null,
	open: (file) => set({ file }),
	close: () => set({ file: null }),
}));

const SITES: Array<{ id: string; name: string; url: string; color: string; tags: string[] }> = [
	{ id: "youtube", name: "YouTube", url: "https://studio.youtube.com/", color: "#ff0033", tags: ["#youtube", "#shorts"] },
	{ id: "tiktok", name: "TikTok", url: "https://www.tiktok.com/upload", color: "#111111", tags: ["#tiktok", "#fyp", "#foryou"] },
	{ id: "instagram", name: "Instagram", url: "https://www.instagram.com/", color: "#d62976", tags: ["#reels", "#instagram", "#explore"] },
	{ id: "facebook", name: "Facebook", url: "https://www.facebook.com/", color: "#1877f2", tags: ["#facebook", "#video"] },
	{ id: "x", name: "X", url: "https://x.com/compose/post", color: "#000000", tags: ["#video"] },
	{ id: "snapchat", name: "Snapchat", url: "https://my.snapchat.com/", color: "#e6c800", tags: ["#snapchat", "#spotlight"] },
];

/** Tags from words in the project name, plus the chosen site's usual ones. */
function suggestTags(projectName: string, site: string | null): string[] {
	const words = projectName
		.split(/[\s_\-.,]+/)
		.map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
		.filter((w) => w.length > 2 && !/^\d+$/.test(w))
		.slice(0, 4)
		.map((w) => `#${w.toLowerCase()}`);
	const extra = SITES.find((s) => s.id === site)?.tags ?? ["#video"];
	return [...new Set([...words, ...extra])];
}

/** After an export: open it, show it in its folder, send it to a phone, or go to an upload page. */
export function ShareDialog() {
	const { file, close } = useShare();
	const desktop = getDesktop();
	const [phone, setPhone] = useState<{ url: string; qr: string | null; minutes: number } | null>(null);
	const [busy, setBusy] = useState(false);
	const [site, setSite] = useState<string | null>(null);
	const [caption, setCaption] = useState("");
	const projectName = useEditor((e) => e.project.getActive()?.metadata.name ?? "");

	useEffect(() => {
		if (!file) {
			setPhone(null);
			setSite(null);
			void desktop?.share?.phoneStop();
			return;
		}
		setCaption(`${projectName}\n\n${suggestTags(projectName, null).join(" ")}`.trim());
	}, [file, projectName, desktop]);

	if (!file) return null;
	const canDesktop = Boolean(desktop?.files && file.path);

	const sendToPhone = async () => {
		if (!desktop?.share || !file.path) return;
		setBusy(true);
		try {
			const result = await desktop.share.phoneStart(file.path);
			if (!result.ok || !result.url) throw new Error(result.error);
			setPhone({ url: result.url, qr: result.qr ?? null, minutes: result.minutes ?? 15 });
		} catch (error) {
			toast.error("Couldn't share to the phone", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	const openSite = async (id: string) => {
		const entry = SITES.find((s) => s.id === id);
		if (!entry) return;
		setSite(id);
		const body = caption.replace(/(\s*#\S+)+\s*$/u, "").trim();
		setCaption(`${body}\n\n${suggestTags(projectName, id).join(" ")}`.trim());
		if (desktop?.share) await desktop.share.openSite(id);
		else window.open(entry.url, "_blank", "noopener");
		if (file.path && desktop?.files) void desktop.files.reveal(file.path);
	};

	const copy = async (text: string, what: string) => {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${what} copied`);
		} catch {
			toast.error("Couldn't copy");
		}
	};

	return (
		<Dialog open onOpenChange={(open) => !open && close()}>
			<DialogContent className="max-w-lg" data-share-dialog>
				<DialogHeader>
					<DialogTitle>Share your video</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-4">
					<p className="truncate text-sm" dir="auto">
						{file.name}
					</p>
					{canDesktop && file.path && (
						<div className="grid grid-cols-3 gap-2">
							<Button variant="outline" size="sm" onClick={() => void desktop?.files?.openPath(file.path as string)}>
								Play
							</Button>
							<Button variant="outline" size="sm" onClick={() => void desktop?.files?.reveal(file.path as string)}>
								Show in folder
							</Button>
							<Button variant="outline" size="sm" disabled={busy} onClick={() => void sendToPhone()}>
								Send to phone
							</Button>
						</div>
					)}
					{phone && (
						<div className="flex items-center gap-3 rounded-md border p-3" data-phone-share>
							{phone.qr && <img src={phone.qr} alt="QR code" className="size-32 rounded bg-white p-1" />}
							<div className="flex min-w-0 flex-col gap-1.5 text-xs">
								<span>Scan with the phone's camera. The phone must be on the same Wi-Fi.</span>
								<span className="text-muted-foreground">
									{`The link works for ${phone.minutes} minutes, or until you close this window. If Windows asks, allow the app on private networks.`}
								</span>
								<button type="button" className="text-primary truncate text-start underline" dir="ltr" onClick={() => void copy(phone.url, "Link")}>
									{phone.url}
								</button>
							</div>
						</div>
					)}
					<div className="flex flex-col gap-2">
						<span className="text-muted-foreground text-xs">
							{canDesktop
								? "Upload: the site opens in your browser and the file's folder opens too. Drag the video onto the page."
								: "Upload: open the site and choose the file you just saved."}
						</span>
						<div className="grid grid-cols-3 gap-2">
							{SITES.map((s) => (
								<button
									key={s.id}
									type="button"
									onClick={() => void openSite(s.id)}
									className={cn(
										"flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium",
										site === s.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
									)}
								>
									<span className="size-2.5 rounded-full" style={{ background: s.color }} />
									{s.name}
								</button>
							))}
						</div>
					</div>
					<div className="flex flex-col gap-1.5">
						<span className="text-muted-foreground text-xs">Caption and hashtags</span>
						<Textarea value={caption} onChange={(e) => setCaption(e.target.value)} className="min-h-24 text-sm" dir="auto" />
						<Button variant="outline" size="sm" onClick={() => void copy(caption, "Caption")}>
							Copy caption
						</Button>
					</div>
				</DialogBody>
				<DialogFooter>
					<Button onClick={close}>Done</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
