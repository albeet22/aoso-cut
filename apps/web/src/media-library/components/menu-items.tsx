// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { toast } from "sonner";
import {
	ContextMenuCheckboxItem,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { useEditor } from "@/editor/use-editor";
import type { MediaAsset } from "@/media/types";
import { useMediaLibrary } from "@/media-library/library";
import { replaceMediaFile } from "./library-bar";

/** Favourite, bin and replace-file items for a media item's right-click menu. */
export function MediaLibraryMenuItems({ item, ids }: { item: MediaAsset; ids: string[] }) {
	const editor = useEditor();
	const projectId = useEditor((e) => e.project.getActive().metadata.id);
	const library = useMediaLibrary((s) => s.byProject[projectId]);
	const toggleFavourite = useMediaLibrary((s) => s.toggleFavourite);
	const moveToBin = useMediaLibrary((s) => s.moveToBin);
	const isFavourite = ids.every((id) => library?.favourites.includes(id));
	const accept = item.type === "audio" ? "audio/*" : item.type === "image" ? "image/*" : "video/*";
	return (
		<>
			<ContextMenuItem onClick={() => toggleFavourite(projectId, ids)}>
				{isFavourite ? "Remove from favourites" : "Add to favourites"}
			</ContextMenuItem>
			<ContextMenuSub>
				<ContextMenuSubTrigger>Move to bin</ContextMenuSubTrigger>
				<ContextMenuSubContent>
					{(library?.bins ?? []).length === 0 && <ContextMenuItem disabled>Make a bin first</ContextMenuItem>}
					{(library?.bins ?? []).map((bin) => (
						<ContextMenuCheckboxItem key={bin.id} checked={library?.binOf[item.id] === bin.id} onClick={() => moveToBin(projectId, ids, bin.id)}>
							{bin.name}
						</ContextMenuCheckboxItem>
					))}
					{library?.binOf[item.id] && (
						<ContextMenuItem onClick={() => moveToBin(projectId, ids, null)}>Take out of bin</ContextMenuItem>
					)}
				</ContextMenuSubContent>
			</ContextMenuSub>
			<ContextMenuItem
				onClick={async () => {
					const file = await pickFile(accept);
					if (!file) return;
					const ok = await replaceMediaFile(editor, item.id, file);
					if (ok) toast.success("File replaced", { description: `Clips of ${item.name} now use ${file.name}.` });
					else toast.error("Couldn't read that file");
				}}
			>
				Replace file…
			</ContextMenuItem>
			<ContextMenuSeparator />
		</>
	);
}

/** Opens the file picker without a mounted input (menus unmount on click). */
export function pickFile(accept: string): Promise<File | null> {
	return new Promise((resolve) => {
		const input = document.createElement("input");
		input.type = "file";
		input.accept = accept;
		input.onchange = () => resolve(input.files?.[0] ?? null);
		input.addEventListener("cancel", () => resolve(null));
		input.click();
	});
}
