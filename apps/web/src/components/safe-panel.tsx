// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { APP_VERSION } from "@/site/version";

/** What to send along when reporting a problem. */
export function errorDetails(error: Error): string {
	return [`AOSO CUT ${APP_VERSION}`, navigator.userAgent, String(error.message), error.stack ?? ""].join("\n");
}

export function CopyDetailsButton({ error }: { error: Error }) {
	return (
		<Button
			variant="ghost"
			size="sm"
			onClick={() => {
				navigator.clipboard
					.writeText(errorDetails(error))
					.then(() => toast.success("Details copied"))
					.catch(() => toast.error("Couldn't copy the details"));
			}}
		>
			Copy the details
		</Button>
	);
}

/**
 * Keeps a problem in one part of the editor from taking the rest down with
 * it: that part says so and offers to open again, and everything else goes on
 * working. Another tool or another clip (`resetKey`) starts fresh too.
 */
export class SafePanel extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null; key?: string }> {
	state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey };

	static getDerivedStateFromError(error: Error) {
		return { error };
	}

	static getDerivedStateFromProps(props: { resetKey?: string }, state: { error: Error | null; key?: string }) {
		return props.resetKey === state.key ? null : { error: null, key: props.resetKey };
	}

	componentDidCatch(error: Error, info: ErrorInfo) {
		console.error("A panel stopped:", error, info.componentStack);
	}

	render() {
		const { error } = this.state;
		if (!error) return this.props.children;
		return (
			<div
				data-rtl-region
				role="alert"
				className="bg-background flex size-full flex-col items-center justify-center gap-3 p-6 text-center"
				data-panel-problem
			>
				<p className="text-sm font-semibold">This part of the editor stopped</p>
				<p className="text-muted-foreground max-w-xs text-xs text-balance">
					Your project is safe, and the rest of the editor keeps working.
				</p>
				<Button size="sm" onClick={() => this.setState({ error: null })}>
					Open it again
				</Button>
				<CopyDetailsButton error={error} />
			</div>
		);
	}
}
