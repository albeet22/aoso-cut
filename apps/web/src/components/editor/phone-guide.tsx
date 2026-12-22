// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Add01Icon, DashboardSpeed01Icon, Delete02Icon, Scissor01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { filmLeader } from "@/preview-art/frames";
import { cn } from "@/utils/ui";
import { CaptionsToolIcon, EffectsToolIcon, SoundsToolIcon, TextToolIcon } from "./tool-icons";

const KEY = "aoso-phone-guide-seen";

const STEPS = [
	{
		title: "Add your videos and photos",
		text: "Tap the + button. They line up on the timeline in the order you pick them.",
		picture: "add",
	},
	{
		title: "Tools along the bottom",
		text: "Tap a tool, then an item: it goes in at the yellow line. Pinch the timeline to zoom, hold a clip to move it, drag its edges to trim it.",
		picture: "tools",
	},
	{
		title: "Tap a clip to edit it",
		text: "Split, Speed, Volume, Color and Delete appear right away. When you are happy, tap Export at the top: the video goes to your gallery.",
		picture: "clip",
	},
] as const;

/** Three short screens the first time the editor opens on a phone. */
export function PhoneGuide() {
	const [open, setOpen] = useState(false);
	const [step, setStep] = useState(0);

	useEffect(() => {
		try {
			setOpen(localStorage.getItem(KEY) !== "true");
		} catch {
			setOpen(false);
		}
	}, []);

	const finish = () => {
		try {
			localStorage.setItem(KEY, "true");
			localStorage.setItem("hasSeenOnboarding", "true");
		} catch {
			// Shown again next time; nothing else lost.
		}
		setOpen(false);
	};

	if (!open) return null;
	const current = STEPS[step];
	const last = step === STEPS.length - 1;
	return (
		<div
			className="bg-background fixed inset-0 z-[80] flex flex-col items-stretch justify-end gap-8 px-6 pt-[calc(var(--app-top)+4rem)] pb-[calc(var(--app-bottom)+1.5rem)]"
			role="dialog"
			aria-modal="true"
			data-phone-guide
		>
			<button type="button" onClick={finish} className="text-muted-foreground absolute end-4 top-[calc(var(--app-top)+0.75rem)] p-2 text-sm" data-guide-skip>
				Skip
			</button>
			<GuidePicture kind={current.picture} />
			<div className="flex flex-col gap-2">
				<h2 className="text-2xl font-semibold">{current.title}</h2>
				<p className="text-muted-foreground text-base">{current.text}</p>
			</div>
			<div className="flex gap-1" aria-hidden>
				{STEPS.map((_, index) => (
					<span key={index} className={cn("h-0.5 flex-1", index <= step ? "bg-foreground" : "bg-muted")} />
				))}
			</div>
			<Button size="lg" className="h-12 w-full text-base" onClick={() => (last ? finish() : setStep(step + 1))} data-guide-next>
				{last ? "Start editing" : "Next"}
			</Button>
		</div>
	);
}

/** The editor in miniature, with the part being explained lit up. */
function GuidePicture({ kind }: { kind: "add" | "tools" | "clip" }) {
	const [leader, setLeader] = useState<string | null>(null);
	useEffect(() => setLeader(filmLeader(3).toDataURL("image/png")), []);
	const dim = (lit: boolean) => (lit ? "opacity-100" : "opacity-35");
	return (
		<div className="bg-well flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg" aria-hidden>
			<div className="flex min-h-0 flex-1 items-center justify-center p-4">
				{leader && <img src={leader} alt="" className="max-h-full w-full rounded-sm object-contain opacity-60" />}
			</div>
			<div className="bg-background relative flex h-24 shrink-0 items-center gap-0.5 overflow-hidden px-4">
				<div className={cn("bg-clip-audio h-11 flex-[3] rounded-[3px]", kind === "clip" ? "outline-mark outline-2" : dim(kind === "add"))} />
				<div className={cn("bg-clip-text-kind h-11 flex-[2] rounded-[3px]", dim(kind === "add"))} />
				<div className={cn("bg-clip-graphic h-11 flex-[2] rounded-[3px]", dim(kind === "add"))} />
				<div className="bg-mark absolute inset-y-0 start-[38%] w-0.5" />
				{kind === "add" && (
					<div className="bg-primary text-primary-foreground absolute end-3 bottom-2 flex size-11 items-center justify-center rounded-lg">
						<HugeiconsIcon icon={Add01Icon} className="size-6" />
					</div>
				)}
			</div>
			<div className={cn("bg-background flex h-14 shrink-0 items-center justify-around border-t", dim(kind !== "add"))}>
				{kind === "clip"
					? [Tick02Icon, Scissor01Icon, DashboardSpeed01Icon, Delete02Icon].map((icon, index) => <HugeiconsIcon key={index} icon={icon} className="size-6" />)
					: [SoundsToolIcon, TextToolIcon, CaptionsToolIcon, EffectsToolIcon].map((Icon, index) => <Icon key={index} className="size-6" />)}
			</div>
		</div>
	);
}
