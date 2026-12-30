// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TracksSnapshotCommand } from "@/commands/timeline";
import type { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import { findMissingMedia, swapMedia, useMediaLibrary, type MediaFilter } from "@/media-library/library";
import { cn } from "@/utils/ui";

const FILTERS: Array<{ id: MediaFilter; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "video", label: "Videos" },
	{ id: "audio", label: "Audio" },
	{ id: "image", label: "Images" },
	{ id: "favourites", label: "Favourites" },
	{ id: "unused", label: "Not used" },
];

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"shrink-0 rounded-md border border-transparent px-2.5 py-1 text-xs phone:px-3 phone:py-2",
				active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
			)}
		>
			{children}
		</button>
	);
}

/** Search box, type filters and bins above the media list. */
export function LibraryBar({
	query,
	onQuery,
	filter,
	onFilter,
	bin,
	onBin,
}: {
	query: string;
	onQuery: (v: string) => void;
	filter: MediaFilter;
	onFilter: (v: MediaFilter) => void;
	bin: string | null;
	onBin: (v: string | null) => void;
}) {
	const projectId = useEditor((e) => e.project.getActive().metadata.id);
	const library = useMediaLibrary((s) => s.byProject[projectId]);
	const addBin = useMediaLibrary((s) => s.addBin);
	const removeBin = useMediaLibrary((s) => s.removeBin);
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const bins = library?.bins ?? [];

	return (
		<div className="flex flex-col gap-2 pb-3" data-library-bar>
			<Input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search media" className="h-9" />
			<div className="flex flex-wrap gap-1">
				{FILTERS.map((f) => (
					<Chip key={f.id} active={filter === f.id} onClick={() => onFilter(f.id)}>
						{f.label}
					</Chip>
				))}
			</div>
			<div className="flex flex-wrap items-center gap-1">
				{bins.length > 0 && (
					<>
						<span className="text-muted-foreground me-1 text-xs">Bins</span>
						<Chip active={bin === null} onClick={() => onBin(null)}>
							Everything
						</Chip>
					</>
				)}
				{bins.map((b) => (
					<span key={b.id} className="group/bin flex items-center">
						<Chip active={bin === b.id} onClick={() => onBin(b.id)}>
							{b.name}
						</Chip>
						<button
							type="button"
							aria-label={`Remove ${b.name}`}
							title="Remove bin (the media stays)"
							onClick={() => {
								removeBin(projectId, b.id);
								if (bin === b.id) onBin(null);
							}}
							className={cn("text-muted-foreground hover:text-destructive reach hidden px-0.5 text-xs group-hover/bin:block phone:px-2", bin === b.id && "phone:block")}
						>
							×
						</button>
					</span>
				))}
				{adding ? (
					<form
						className="flex items-center gap-1"
						onSubmit={(e) => {
							e.preventDefault();
							if (name.trim()) onBin(addBin(projectId, name));
							setName("");
							setAdding(false);
						}}
					>
						<Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Bin name" className="h-7 w-28 text-xs" />
						<Button size="sm" type="submit" className="h-7">
							Add
						</Button>
					</form>
				) : (
					<button type="button" onClick={() => setAdding(true)} className="text-muted-foreground hover:text-foreground reach px-1 text-xs phone:px-2">
						+ New bin
					</button>
				)}
			</div>
		</div>
	);
}

/** Swaps the file behind every clip of `fromId` for a newly imported one. */
export async function replaceMediaFile(editor: EditorCore, fromId: string, file: File): Promise<boolean> {
	const [processed] = await processMediaAssets({ files: [file] });
	if (!processed) return false;
	const asset = await editor.media.addMediaAsset({ projectId: editor.project.getActive().metadata.id, asset: processed });
	if (!asset) return false;
	const before = editor.scenes.getActiveScene().tracks;
	const command = new TracksSnapshotCommand({ before, after: swapMedia(before, fromId, asset.id) });
	command.label = "Replace media";
	editor.command.execute({ command });
	return true;
}

/** A warning with "Relink" buttons when clips have lost their media. */
export function MissingMediaBanner() {
	const editor = useEditor();
	const tracks = useEditor((e) => e.scenes.getActiveScene().tracks);
	const assets = useEditor((e) => e.media.getAssets());
	const missing = findMissingMedia([{ tracks }], assets);
	const input = useRef<HTMLInputElement>(null);
	const target = useRef<string | null>(null);
	if (missing.length === 0) return null;
	return (
		<div className="mb-3 flex flex-col gap-1.5 rounded-md border border-s-mark border-transparent bg-accent border-s-2 p-3" data-missing-media>
			<input
				ref={input}
				type="file"
				accept="image/*,video/*,audio/*"
				className="hidden"
				onChange={async (e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (!file || !target.current) return;
					const ok = await replaceMediaFile(editor, target.current, file);
					if (ok) toast.success("Relinked", { description: file.name });
					else toast.error("Couldn't read that file");
				}}
			/>
			<span className="text-xs font-medium">
				{missing.length === 1 ? "1 file is missing from this project" : `${missing.length} files are missing from this project`}
			</span>
			{missing.map((m) => (
				<div key={m.mediaId} className="flex items-center justify-between gap-2 text-xs">
					<span className="truncate">{`${m.name}, ${m.clips} clips`}</span>
					<Button
						size="sm"
						variant="outline"
						className="h-6"
						onClick={() => {
							target.current = m.mediaId;
							input.current?.click();
						}}
					>
						Relink…
					</Button>
				</div>
			))}
		</div>
	);
}
