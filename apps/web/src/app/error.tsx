// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect } from "react";
import { LogoMark } from "@/components/logo-mark";
import { CopyDetailsButton } from "@/components/safe-panel";
import { Button } from "@/components/ui/button";

/** A page that could not be shown. Projects are on the device, saved as they are worked on. */
export default function PageProblem({ error, reset }: { error: Error; reset: () => void }) {
	useEffect(() => {
		console.error(error);
	}, [error]);
	return (
		<main data-rtl-region role="alert" className="bg-background flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
			<LogoMark className="size-12" />
			<h1 className="text-lg font-semibold">Something stopped the app</h1>
			<p className="text-muted-foreground max-w-sm text-sm text-balance">
				Your projects are safe: they are saved on this device as you work.
			</p>
			<div className="mt-2 flex flex-wrap justify-center gap-2">
				<Button
					onClick={() => {
						reset();
						window.location.reload();
					}}
				>
					Open again
				</Button>
				<Button variant="secondary" onClick={() => window.location.assign("/projects/")}>
					My projects
				</Button>
			</div>
			<CopyDetailsButton error={error} />
		</main>
	);
}
