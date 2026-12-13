// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Cancel01Icon, CheckmarkCircle02Icon, Alert02Icon, Share08Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { useExportQueue } from "@/export/queue";
import { useExportScreen } from "@/export/export-screen-store";
import { useBackButton } from "@/android/back";
import { toast } from "sonner";

/** Share of the ring for making the video; the rest is saving it. */
const MAKING_SHARE = 0.92;

function formatTime(seconds: number): string {
	const s = Math.max(0, Math.round(seconds));
	const m = Math.floor(s / 60);
	return m > 0 ? `${m}:${String(s % 60).padStart(2, "0")}` : `0:${String(s).padStart(2, "0")}`;
}

/** Keeps the screen on while the video is made: a sleeping phone pauses the app. */
function useWakeLock(on: boolean) {
	useEffect(() => {
		if (!on) return;
		type Lock = { release: () => Promise<void> };
		const wake = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<Lock> } }).wakeLock;
		if (!wake) return;
		let lock: Lock | null = null;
		let stopped = false;
		const take = () => {
			void wake
				.request("screen")
				.then((l) => {
					if (stopped) void l.release();
					else lock = l;
				})
				.catch(() => {});
		};
		take();
		// The lock is let go when the app is hidden; take it again on return.
		const back = () => {
			if (document.visibilityState === "visible") take();
		};
		document.addEventListener("visibilitychange", back);
		return () => {
			stopped = true;
			document.removeEventListener("visibilitychange", back);
			void lock?.release().catch(() => {});
		};
	}, [on]);
}

/**
 * The phone's export page, like CapCut's: the percentage in a big ring, time
 * left, Cancel, then where the video was saved with Share and Done.
 */
export function ExportScreen() {
	const editor = useEditor();
	const making = useEditor((e) => e.project.getExportState());
	const queueRunning = useExportQueue((q) => q.jobs.some((j) => j.status === "running"));
	const screen = useExportScreen();
	const thumbnail = useEditor((e) => e.project.getActiveOrNull()?.metadata.thumbnail ?? null);
	const startedAt = useRef<number | null>(null);
	const [now, setNow] = useState(() => performance.now());

	const isMaking = screen.watching && making.isExporting && !queueRunning;
	const phase = isMaking ? "making" : screen.watching ? screen.phase : "idle";
	const visible = screen.watching && phase !== "idle";

	useEffect(() => {
		if (!isMaking) {
			startedAt.current = null;
			return;
		}
		startedAt.current = performance.now();
		setNow(performance.now());
		const id = setInterval(() => setNow(performance.now()), 1000);
		return () => clearInterval(id);
	}, [isMaking]);

	useWakeLock(visible && (phase === "making" || phase === "saving"));

	// Back doesn't leave while the video is made (Cancel does that); once
	// it's finished, Back closes this page.
	useBackButton(() => {
		const state = useExportScreen.getState();
		if (!state.watching) return false;
		if (state.phase === "done" || state.phase === "failed") {
			state.close();
			editor.project.clearExportState();
		} else {
			toast.info("The export goes on", { description: "To stop it, tap Cancel export." });
		}
		return true;
	}, 10);

	// Leaving the editor anyway: the page isn't shown again in the next
	// project, and saving reports with messages instead.
	useEffect(() => () => useExportScreen.getState().close(), []);

	if (!visible) return null;

	const progress =
		phase === "making" ? making.progress * MAKING_SHARE : phase === "saving" ? MAKING_SHARE + screen.saved * (1 - MAKING_SHARE) : 1;
	const percent = Math.min(100, Math.floor(progress * 100));
	const elapsed = startedAt.current === null ? 0 : (now - startedAt.current) / 1000;
	const left = phase === "making" && making.progress > 0.03 ? (elapsed / making.progress) * (1 - making.progress) : null;

	const close = () => {
		useExportScreen.getState().close();
		editor.project.clearExportState();
	};

	const radius = 88;
	const circumference = 2 * Math.PI * radius;

	return (
		<div
			className="bg-background fixed inset-0 z-[150] flex flex-col items-center px-6 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),20px)]"
			role="dialog"
			aria-modal="true"
			aria-label="Export"
			data-export-screen
			data-phase={phase}
			data-rtl-region
		>
			<div className="flex h-12 w-full items-center justify-between">
				<span className="text-base font-semibold">
					{phase === "done" ? "Export finished" : phase === "failed" ? "Export failed" : "Exporting"}
				</span>
				{(phase === "done" || phase === "failed") && (
					<button type="button" aria-label="Close" className="hover:bg-accent flex size-10 items-center justify-center rounded-full" onClick={close}>
						<HugeiconsIcon icon={Cancel01Icon} className="size-5" />
					</button>
				)}
			</div>

			<div className="flex w-full flex-1 flex-col items-center justify-center gap-6">
				<div className="relative flex size-[220px] items-center justify-center">
					{thumbnail && (
						<img src={thumbnail} alt="" className="absolute size-[168px] rounded-full object-cover opacity-35 blur-[1px]" />
					)}
					<svg viewBox="0 0 200 200" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
						<circle cx="100" cy="100" r={radius} fill="none" strokeWidth="10" className="stroke-muted" />
						<circle
							cx="100"
							cy="100"
							r={radius}
							fill="none"
							strokeWidth="10"
							strokeLinecap="round"
							className={phase === "failed" ? "stroke-destructive" : "stroke-primary"}
							strokeDasharray={circumference}
							strokeDashoffset={circumference * (1 - progress)}
							style={{ transition: "stroke-dashoffset 0.4s ease" }}
						/>
					</svg>
					{phase === "done" ? (
						<HugeiconsIcon icon={CheckmarkCircle02Icon} className="text-primary relative size-20" />
					) : phase === "failed" ? (
						<HugeiconsIcon icon={Alert02Icon} className="text-destructive relative size-20" />
					) : (
						<span className="relative text-5xl font-bold tabular-nums" dir="ltr" data-export-percent>
							{`${percent}%`}
						</span>
					)}
				</div>

				<div className="flex flex-col items-center gap-1.5 text-center">
					{phase === "making" && (
						<>
							{screen.batch && screen.batch.total > 1 && (
								<span className="text-primary text-sm font-semibold">{`Video ${screen.batch.index + 1} of ${screen.batch.total}`}</span>
							)}
							<span className="text-base font-medium">Making your video…</span>
							<span className="text-muted-foreground text-sm">
								{left === null ? "Working out the time left…" : `About ${formatTime(left)} left`}
							</span>
						</>
					)}
					{phase === "saving" && (
						<>
							<span className="text-base font-medium">Saving to your gallery…</span>
							<span className="text-muted-foreground text-sm">{screen.name}</span>
						</>
					)}
					{phase === "done" && (
						<>
							<span className="text-base font-medium">
								{screen.batch && screen.batch.total > 1 ? `${screen.batch.total} videos saved to your phone` : "Saved to your phone"}
							</span>
							<span className="text-muted-foreground text-sm break-all" dir="auto">
								{screen.where ? `${screen.where}` : screen.name}
							</span>
						</>
					)}
					{phase === "failed" && (
						<>
							<span className="text-base font-medium">The video wasn't saved</span>
							<span className="text-muted-foreground max-h-32 overflow-y-auto text-xs break-words">{screen.error}</span>
						</>
					)}
				</div>

				{(phase === "making" || phase === "saving") && (
					<p className="bg-muted/60 text-muted-foreground rounded-lg px-3 py-2 text-center text-xs">
						Keep AOSO CUT open and the screen on until it finishes.
					</p>
				)}
			</div>

			<div className="flex w-full flex-col gap-2">
				{phase === "making" && (
					<Button variant="outline" className="h-12 w-full text-base" onClick={() => editor.project.cancelExport()} data-export-cancel>
						Cancel export
					</Button>
				)}
				{phase === "done" && (
					<>
						{screen.share && (
							<Button variant="outline" className="h-12 w-full gap-2 text-base" onClick={() => screen.share?.()}>
								<HugeiconsIcon icon={Share08Icon} className="size-5" />
								Share
							</Button>
						)}
						<Button className="h-12 w-full text-base" onClick={close} data-export-done>
							Done
						</Button>
					</>
				)}
				{phase === "failed" && (
					<Button className="h-12 w-full text-base" onClick={close}>
						Close
					</Button>
				)}
			</div>
		</div>
	);
}
