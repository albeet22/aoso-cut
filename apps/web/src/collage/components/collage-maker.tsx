// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import { buildCollage, type CollageAnimation } from "@/collage/apply";
import { COLLAGE_LAYOUTS, type CellShape, type CollageLayout } from "@/collage/layouts";
import { cn } from "@/utils/ui";

const SHAPES: Array<{ id: CellShape; label: string }> = [
	{ id: "rectangle", label: "Squares" },
	{ id: "ellipse", label: "Circles" },
	{ id: "heart", label: "Hearts" },
	{ id: "diamond", label: "Diamonds" },
];
const ANIMATIONS: Array<{ id: CollageAnimation; label: string }> = [
	{ id: "pop", label: "Pop in" },
	{ id: "slide", label: "Slide in" },
	{ id: "fade", label: "Fade in" },
	{ id: "none", label: "None" },
];
const BACKGROUNDS = ["#ffffff", "#111111", "#f5e6d3", "#fde68a", "#fbcfe8", "#bfdbfe"];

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

function LayoutIcon({ layout, active, onClick }: { layout: CollageLayout; active: boolean; onClick: () => void }) {
	return (
		<button
			type="button"
			title={layout.name}
			aria-label={layout.name}
			aria-pressed={active}
			onClick={onClick}
			className={cn("relative aspect-video w-full rounded border-2 bg-muted", active ? "border-primary" : "border-transparent")}
		>
			{layout.cells.map((cell, i) => (
				<span
					key={i}
					className="bg-foreground/35 absolute rounded-[2px]"
					style={{
						left: `calc(${(cell.x - cell.w / 2) * 100}% + 1px)`,
						top: `calc(${(cell.y - cell.h / 2) * 100}% + 1px)`,
						width: `calc(${cell.w * 100}% - 2px)`,
						height: `calc(${cell.h * 100}% - 2px)`,
					}}
				/>
			))}
		</button>
	);
}

/** Templates tab: pick a grid, photos or videos, and style; the collage lands at the end. */
export function CollageMaker() {
	const editor = useEditor();
	const assets = useEditor((e) => e.media.getAssets());
	const media = useMemo(() => assets.filter((a) => (a.type === "image" || a.type === "video") && !a.ephemeral), [assets]);
	const [open, setOpen] = useState(false);
	const [layoutId, setLayoutId] = useState("grid-4");
	const [picked, setPicked] = useState<string[]>([]);
	const [gap, setGap] = useState(0.015);
	const [shape, setShape] = useState<CellShape>("rectangle");
	const [border, setBorder] = useState(0);
	const [background, setBackground] = useState("#ffffff");
	const [animation, setAnimation] = useState<CollageAnimation>("pop");
	const [seconds, setSeconds] = useState(5);
	const layout = COLLAGE_LAYOUTS.find((l) => l.id === layoutId) ?? COLLAGE_LAYOUTS[0];
	const chosen = picked.map((id) => media.find((m) => m.id === id)).filter((m): m is NonNullable<typeof m> => !!m);

	if (!open) {
		return (
			<div className="flex flex-col gap-3 border-b pb-5">
				<div className="flex flex-col">
					<span className="text-sm font-semibold">Collage maker</span>
					<span className="text-muted-foreground text-xs">Several photos or videos on one screen.</span>
				</div>
				<Button variant="secondary" onClick={() => setOpen(true)}>
					Make a collage
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-4 border-b pb-5" data-collage-maker>
			<div className="flex items-center justify-between">
				<span className="text-sm font-medium">Collage maker</span>
				<Button size="sm" variant="text" onClick={() => setOpen(false)}>
					Close
				</Button>
			</div>
			<div className="grid grid-cols-4 gap-1.5">
				{COLLAGE_LAYOUTS.map((l) => (
					<LayoutIcon key={l.id} layout={l} active={layoutId === l.id} onClick={() => setLayoutId(l.id)} />
				))}
			</div>
			<span className="text-muted-foreground text-xs">{`Pick up to ${layout.cells.length} (${chosen.length} chosen)`}</span>
			{media.length === 0 ? (
				<p className="text-muted-foreground rounded-md border border-dashed p-3 text-center text-xs">Import photos or videos first.</p>
			) : (
				<div className="grid grid-cols-4 gap-1.5">
					{media.map((asset) => {
						const order = picked.indexOf(asset.id);
						return (
							<button
								key={asset.id}
								type="button"
								title={asset.name}
								onClick={() =>
									setPicked((list) =>
										list.includes(asset.id)
											? list.filter((x) => x !== asset.id)
											: list.length < layout.cells.length
												? [...list, asset.id]
												: list,
									)
								}
								className={cn(
									"relative aspect-square overflow-hidden rounded-md border-2 bg-black",
									order >= 0 ? "border-primary" : "border-transparent opacity-70 hover:opacity-100",
								)}
							>
								{(asset.thumbnailUrl || (asset.type === "image" && asset.url)) && (
									<img src={asset.thumbnailUrl || asset.url} alt={asset.name} className="size-full object-cover" />
								)}
								{order >= 0 && (
									<span className="bg-primary text-primary-foreground absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full text-[10px]">
										{order + 1}
									</span>
								)}
							</button>
						);
					})}
				</div>
			)}
			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Shape</span>
				<div className="flex flex-wrap gap-1">
					{SHAPES.map((s) => (
						<Chip key={s.id} active={shape === s.id} onClick={() => setShape(s.id)}>
							{s.label}
						</Chip>
					))}
				</div>
			</div>
			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Gap</span>
				<Slider value={[gap]} min={0} max={0.06} step={0.0025} aria-label="Gap" onValueChange={([v]) => setGap(v)} />
				<span className="text-muted-foreground text-xs">Border</span>
				<Slider value={[border]} min={0} max={20} step={1} aria-label="Border" onValueChange={([v]) => setBorder(v)} />
			</div>
			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Background</span>
				<div className="flex gap-1.5">
					{BACKGROUNDS.map((color) => (
						<button
							key={color}
							type="button"
							aria-label={color}
							onClick={() => setBackground(color)}
							className={cn("size-6 rounded-full border", background === color && "ring-primary ring-2 ring-offset-1")}
							style={{ background: color }}
						/>
					))}
				</div>
			</div>
			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Animation</span>
				<div className="flex flex-wrap gap-1">
					{ANIMATIONS.map((a) => (
						<Chip key={a.id} active={animation === a.id} onClick={() => setAnimation(a.id)}>
							{a.label}
						</Chip>
					))}
				</div>
			</div>
			<div className="flex flex-col gap-1.5">
				<div className="flex justify-between text-xs">
					<span className="text-muted-foreground">Length</span>
					<span className="tabular-nums" dir="ltr">{`${seconds}s`}</span>
				</div>
				<Slider value={[seconds]} min={2} max={20} step={1} aria-label="Length" onValueChange={([v]) => setSeconds(v)} />
			</div>
			<Button
				disabled={chosen.length === 0}
				onClick={() => {
					try {
						buildCollage(editor, { media: chosen, layout, gap, shape, border, borderColor: "#ffffff", background, animation, seconds });
						toast.success("Collage added", { description: "It's at the end of the timeline; every cell is a clip you can adjust." });
						setPicked([]);
						setOpen(false);
					} catch (error) {
						toast.error("Couldn't make the collage", { description: error instanceof Error ? error.message : undefined });
					}
				}}
			>
				{chosen.length === 0 ? "Pick photos or videos" : "Make collage"}
			</Button>
		</div>
	);
}
