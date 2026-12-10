// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Add01Icon, Download04Icon, Scissor01Icon, TextFontIcon, MusicNote03Icon, SparklesIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/ui";

const KEY = "aoso-phone-guide-seen";

const STEPS = [
	{
		title: "Add your videos and photos",
		text: "Tap the big + button. They line up on the timeline in the order you pick them.",
		picture: "add",
	},
	{
		title: "Tools along the bottom",
		text: "Music, Text, Stickers, Effects and more. Tap one, then tap an item to add it where the white line is. Pinch the timeline to zoom; hold a clip to move it; drag its edges to trim.",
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
			className="bg-background/95 fixed inset-0 z-[80] flex flex-col items-center justify-center gap-6 px-6 pt-[var(--app-top)] pb-[calc(var(--app-bottom)+1.5rem)] backdrop-blur"
			role="dialog"
			aria-modal="true"
			data-phone-guide
		>
			<button type="button" onClick={finish} className="text-muted-foreground absolute end-4 top-[calc(var(--app-top)+0.75rem)] p-2 text-sm" data-guide-skip>
				Skip
			</button>
			<GuidePicture kind={current.picture} />
			<div className="flex max-w-sm flex-col gap-2 text-center">
				<h2 className="text-xl font-bold">{current.title}</h2>
				<p className="text-muted-foreground text-sm leading-relaxed">{current.text}</p>
			</div>
			<div className="flex gap-2" aria-hidden>
				{STEPS.map((_, index) => (
					<span key={index} className={cn("h-2 rounded-full transition-all", index === step ? "bg-primary w-6" : "bg-muted w-2")} />
				))}
			</div>
			<Button size="lg" className="h-12 w-full max-w-sm text-base" onClick={() => (last ? finish() : setStep(step + 1))} data-guide-next>
				{last ? "Start editing" : "Next"}
			</Button>
		</div>
	);
}

function GuidePicture({ kind }: { kind: "add" | "tools" | "clip" }) {
	return (
		<div className="bg-muted/40 relative flex h-56 w-full max-w-xs flex-col overflow-hidden rounded-3xl border" aria-hidden>
			<div className="bg-muted m-3 mb-2 h-20 rounded-xl" />
			<div className="relative mx-3 flex h-10 items-center gap-1">
				<div className={cn("h-8 flex-1 rounded-md bg-sky-500/60", kind === "clip" && "ring-primary ring-2")} />
				<div className="h-8 flex-1 rounded-md bg-sky-500/40" />
				<div className="h-8 w-10 rounded-md bg-sky-500/30" />
				<div className="absolute inset-y-0 start-1/3 w-0.5 bg-white" />
			</div>
			{kind === "add" && (
				<div className="bg-primary text-primary-foreground absolute end-4 bottom-14 flex size-12 animate-bounce items-center justify-center rounded-full shadow-lg">
					<HugeiconsIcon icon={Add01Icon} className="size-6" />
				</div>
			)}
			<div className="mt-auto flex justify-around border-t px-2 py-2">
				{kind === "clip"
					? [Tick02Icon, Scissor01Icon, SparklesIcon, Download04Icon].map((icon, index) => (
							<span key={index} className={cn("flex size-9 items-center justify-center rounded-lg", index === 1 && "bg-primary/20 text-primary")}>
								<HugeiconsIcon icon={icon} className="size-5" />
							</span>
						))
					: [MusicNote03Icon, TextFontIcon, SparklesIcon, Scissor01Icon].map((icon, index) => (
							<span key={index} className={cn("flex size-9 items-center justify-center rounded-lg", kind === "tools" && index === 0 && "bg-primary/20 text-primary animate-pulse")}>
								<HugeiconsIcon icon={icon} className="size-5" />
							</span>
						))}
			</div>
		</div>
	);
}
