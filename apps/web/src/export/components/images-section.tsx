// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Camera01Icon } from "@hugeicons/core-free-icons";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { useEditor } from "@/editor/use-editor";
import { exportImageSequence, type ImageFormat, saveCurrentFrame, sequenceTimes } from "@/export/images";
import { cn } from "@/utils/ui";

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"rounded-md border px-2 py-1 text-xs",
				active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
			)}
		>
			{children}
		</button>
	);
}

/** Preview toolbar: save the frame under the playhead as a PNG. */
export function SaveFrameButton() {
	const editor = useEditor();
	const [busy, setBusy] = useState(false);
	return (
		<Button
			variant="text"
			size="icon"
			aria-label="Save frame"
			title="Save this frame as a picture"
			disabled={busy}
			onClick={async () => {
				setBusy(true);
				try {
					await saveCurrentFrame(editor, "png");
				} finally {
					setBusy(false);
				}
			}}
		>
			<HugeiconsIcon icon={Camera01Icon} />
		</Button>
	);
}

/** Export popover: this frame, or the whole video as pictures. */
export function ImagesSection({ onDone }: { onDone: () => void }) {
	const editor = useEditor();
	const fps = editor.project.getActive().settings.fps;
	const projectFps = Math.round((fps.numerator / fps.denominator) * 100) / 100;
	const [format, setFormat] = useState<ImageFormat>("png");
	const [perSecond, setPerSecond] = useState(1);
	const [noBackground, setNoBackground] = useState(false);
	// Only PNG can be seen through.
	const seeThrough = noBackground && format === "png";
	const duration = useEditor((e) => e.timeline.getTotalDuration());
	const count = sequenceTimes(duration, perSecond).length;
	const rates = [...new Set([1, 5, 10, projectFps])];

	return (
		<Section collapsible defaultOpen={false}>
			<SectionHeader>
				<SectionTitle>Pictures</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-2" data-images-export>
					<div className="flex gap-1.5">
						<Chip active={format === "png"} onClick={() => setFormat("png")}>
							PNG
						</Chip>
						<Chip active={format === "jpeg"} onClick={() => setFormat("jpeg")}>
							JPG
						</Chip>
					</div>
					{format === "png" && (
						<div className="flex min-h-7 items-center justify-between gap-2">
							<Label htmlFor="png-no-background">Transparent background</Label>
							<Switch id="png-no-background" checked={noBackground} onCheckedChange={setNoBackground} />
						</div>
					)}
					<Button
						variant="outline"
						onClick={() => {
							onDone();
							void saveCurrentFrame(editor, format, seeThrough);
						}}
					>
						Save this frame
					</Button>
					<span className="text-muted-foreground text-xs">Whole video as pictures</span>
					<div className="flex flex-wrap gap-1.5">
						{rates.map((rate) => (
							<Chip key={rate} active={perSecond === rate} onClick={() => setPerSecond(rate)}>
								{rate === projectFps ? `Every frame (${rate})` : `${rate} a second`}
							</Chip>
						))}
					</div>
					<Button
						variant="outline"
						disabled={count === 0}
						onClick={() => {
							onDone();
							void exportImageSequence(editor, { perSecond, format, seeThrough });
						}}
					>
						{`Save ${count} pictures`}
					</Button>
				</div>
			</SectionContent>
		</Section>
	);
}
