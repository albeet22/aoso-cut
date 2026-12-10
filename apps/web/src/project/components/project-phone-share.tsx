// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getDesktop } from "@/desktop/bridge";

/** A project file saved on the computer, offered to the phone over Wi-Fi. */
export const useProjectPhoneShare = create<{ path: string | null; open: (path: string) => void; close: () => void }>()((set) => ({
	path: null,
	open: (path) => set({ path }),
	close: () => set({ path: null }),
}));

export function ProjectPhoneShareDialog() {
	const { path, close } = useProjectPhoneShare();
	const desktop = getDesktop();
	const [phone, setPhone] = useState<{ url: string; qr: string | null; minutes: number } | null>(null);

	useEffect(() => {
		if (!path || !desktop?.share) {
			setPhone(null);
			void desktop?.share?.phoneStop();
			return;
		}
		let live = true;
		void desktop.share
			.phoneStart(path)
			.then((result) => {
				if (!live) return;
				if (!result.ok || !result.url) throw new Error(result.error);
				setPhone({ url: result.url, qr: result.qr ?? null, minutes: result.minutes ?? 15 });
			})
			.catch((error) => toast.error("Couldn't share to the phone", { description: error instanceof Error ? error.message : undefined }));
		return () => {
			live = false;
		};
	}, [path, desktop]);

	if (!path) return null;
	return (
		<Dialog open onOpenChange={(open) => !open && close()}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle>Open this project on your phone</DialogTitle>
				</DialogHeader>
				<DialogBody className="flex flex-col gap-3 text-sm" data-project-phone-share>
					<ol className="text-muted-foreground list-decimal space-y-1 ps-5 text-xs">
						<li>Scan the code with the phone's camera (same Wi-Fi) to download the project file.</li>
						<li>In AOSO CUT on the phone, tap "Open backup" and choose the file from Downloads.</li>
					</ol>
					{phone ? (
						<div className="flex items-center gap-3 rounded-md border p-3">
							{phone.qr && <img src={phone.qr} alt="QR code" className="size-36 rounded bg-white p-1" />}
							<div className="flex min-w-0 flex-col gap-1 text-xs">
								<span>{`The link works for ${phone.minutes} minutes, or until you close this window.`}</span>
								<button
									type="button"
									className="text-primary truncate text-start underline"
									dir="ltr"
									onClick={() => void navigator.clipboard?.writeText(phone.url).then(() => toast.success("Link copied"))}
								>
									{phone.url}
								</button>
							</div>
						</div>
					) : (
						<span className="text-muted-foreground text-xs">Preparing the link…</span>
					)}
					<span className="text-muted-foreground text-xs">
						To bring a phone project to the computer: on the phone, choose "Save backup", then Share it (or copy it over USB) and use "Open backup" here.
					</span>
				</DialogBody>
				<DialogFooter>
					{desktop?.files && (
						<Button variant="outline" onClick={() => void desktop.files?.reveal(path)}>
							Show in folder
						</Button>
					)}
					<Button onClick={close}>Done</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
