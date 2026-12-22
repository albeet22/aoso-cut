// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { editorHref } from "@/app-target";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	Clock01Icon,
	Delete02Icon,
	Folder01Icon,
	FolderAddIcon,
	FolderEditIcon,
	Layout01Icon,
	PinIcon,
	PinOffIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
	ContextMenuCheckboxItem,
	ContextMenuItem,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenuCheckboxItem,
	DropdownMenuItem,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useEditor } from "@/editor/use-editor";
import { useProjectOrganizer } from "@/project/organizer";
import { listVersions, type VersionSummary } from "@/project/versions";
import { restoreVersion, saveNamedVersion } from "@/project/version-actions";
import { cn } from "@/utils/ui";
import { useRouter } from "next/navigation";
import { saveProjectAsTemplate, startFromTemplate } from "@/user-presets/project-templates";

/** Folder chips above the projects: All, Pinned, your folders, and a new-folder box. */
export function FolderBar({
	counts,
}: {
	counts: { all: number; pinned: number; templates: number; byFolder: Record<string, number> };
}) {
	const { folders, view, setView, createFolder, renameFolder, deleteFolder } = useProjectOrganizer();
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const [editing, setEditing] = useState<string | null>(null);

	const chip = (id: string, label: string, count: number) => (
		<button
			key={id}
			type="button"
			aria-pressed={view === id}
			onClick={() => setView(id)}
			className={cn(
				"flex h-8 items-center gap-2 rounded-md px-3 text-sm",
				view === id ? "bg-accent font-semibold" : "text-muted-foreground hover:text-foreground",
			)}
		>
			{label}
			<span className="text-muted-foreground text-xs tabular-nums">{count}</span>
		</button>
	);

	const current = folders.find((f) => f.id === view);

	return (
		<div className="-mx-3 flex flex-wrap items-center gap-1" data-folder-bar>
			{chip("all", "All projects", counts.all)}
			{counts.pinned > 0 && chip("pinned", "Pinned", counts.pinned)}
			{counts.templates > 0 && chip("templates", "Templates", counts.templates)}
			{folders.map((folder) =>
				editing === folder.id ? (
					<Input
						key={folder.id}
						autoFocus
						defaultValue={folder.name}
						className="h-8 w-40"
						onBlur={(e) => {
							renameFolder(folder.id, e.target.value);
							setEditing(null);
						}}
						onKeyDown={(e) => {
							if (e.key === "Enter") (e.target as HTMLInputElement).blur();
							if (e.key === "Escape") setEditing(null);
						}}
					/>
				) : (
					chip(folder.id, folder.name, counts.byFolder[folder.id] ?? 0)
				),
			)}
			{adding ? (
				<form
					className="flex items-center gap-1"
					onSubmit={(e) => {
						e.preventDefault();
						if (name.trim()) setView(createFolder(name));
						setName("");
						setAdding(false);
					}}
				>
					<Input
						autoFocus
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="Folder name"
						className="h-8 w-40"
						onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
					/>
					<Button size="sm" type="submit">
						Create
					</Button>
				</form>
			) : (
				<Button size="sm" variant="text" onClick={() => setAdding(true)}>
					<HugeiconsIcon icon={FolderAddIcon} />
					New folder
				</Button>
			)}
			{current && (
				<div className="ms-auto flex items-center gap-1">
					<Button size="sm" variant="text" onClick={() => setEditing(current.id)}>
						<HugeiconsIcon icon={FolderEditIcon} />
						Rename folder
					</Button>
					<Button
						size="sm"
						variant="text"
						onClick={() => {
							deleteFolder(current.id);
							toast.success("Folder removed", { description: "Its projects are still in All projects." });
						}}
					>
						<HugeiconsIcon icon={Delete02Icon} />
						Remove folder
					</Button>
				</div>
			)}
		</div>
	);
}

/** Pin / Move to folder / Version history, for the project's ⋯ menu. */
export function OrganizeDropdownItems({ projectId, onVersions }: { projectId: string; onVersions: () => void }) {
	const { folders, folderOf, pinned, togglePin, moveTo } = useProjectOrganizer();
	const isPinned = pinned.includes(projectId);
	return (
		<>
			<DropdownMenuItem onClick={() => togglePin(projectId)}>
				<HugeiconsIcon icon={isPinned ? PinOffIcon : PinIcon} />
				{isPinned ? "Unpin" : "Pin to top"}
			</DropdownMenuItem>
			<DropdownMenuSub>
				<DropdownMenuSubTrigger>
					<HugeiconsIcon icon={Folder01Icon} />
					Move to folder
				</DropdownMenuSubTrigger>
				<DropdownMenuSubContent>
					{folders.length === 0 && <DropdownMenuItem disabled>Make a folder first</DropdownMenuItem>}
					{folders.map((folder) => (
						<DropdownMenuCheckboxItem key={folder.id} checked={folderOf[projectId] === folder.id} onClick={() => moveTo([projectId], folder.id)}>
							{folder.name}
						</DropdownMenuCheckboxItem>
					))}
					{folderOf[projectId] && (
						<DropdownMenuItem onClick={() => moveTo([projectId], null)}>Take out of folder</DropdownMenuItem>
					)}
				</DropdownMenuSubContent>
			</DropdownMenuSub>
			<DropdownMenuItem onClick={onVersions}>
				<HugeiconsIcon icon={Clock01Icon} />
				Version history…
			</DropdownMenuItem>
			<TemplateDropdownItem projectId={projectId} />
		</>
	);
}

function useTemplateAction(projectId: string) {
	const editor = useEditor();
	const router = useRouter();
	const isTemplate = useProjectOrganizer((state) => state.templates.includes(projectId));
	const run = async () => {
		try {
			if (isTemplate) {
				const id = await startFromTemplate(editor, projectId);
				router.push(editorHref(id));
			} else {
				await saveProjectAsTemplate(editor, projectId);
				toast.success("Saved as a template", { description: "Find it under Templates here and in the editor's Templates tab." });
			}
		} catch (error) {
			toast.error("Couldn't do that", { description: error instanceof Error ? error.message : undefined });
		}
	};
	return { isTemplate, run };
}

function TemplateDropdownItem({ projectId }: { projectId: string }) {
	const { isTemplate, run } = useTemplateAction(projectId);
	return (
		<DropdownMenuItem onClick={() => void run()}>
			<HugeiconsIcon icon={Layout01Icon} />
			{isTemplate ? "Start a project from this" : "Save as template"}
		</DropdownMenuItem>
	);
}

function TemplateContextItem({ projectId }: { projectId: string }) {
	const { isTemplate, run } = useTemplateAction(projectId);
	return (
		<ContextMenuItem icon={<HugeiconsIcon icon={Layout01Icon} />} onClick={() => void run()}>
			{isTemplate ? "Start a project from this" : "Save as template"}
		</ContextMenuItem>
	);
}

export function OrganizeContextItems({ projectId, onVersions }: { projectId: string; onVersions: () => void }) {
	const { folders, folderOf, pinned, togglePin, moveTo } = useProjectOrganizer();
	const isPinned = pinned.includes(projectId);
	return (
		<>
			<ContextMenuItem icon={<HugeiconsIcon icon={isPinned ? PinOffIcon : PinIcon} />} onClick={() => togglePin(projectId)}>
				{isPinned ? "Unpin" : "Pin to top"}
			</ContextMenuItem>
			<ContextMenuSub>
				<ContextMenuSubTrigger>Move to folder</ContextMenuSubTrigger>
				<ContextMenuSubContent>
					{folders.length === 0 && <ContextMenuItem disabled>Make a folder first</ContextMenuItem>}
					{folders.map((folder) => (
						<ContextMenuCheckboxItem key={folder.id} checked={folderOf[projectId] === folder.id} onClick={() => moveTo([projectId], folder.id)}>
							{folder.name}
						</ContextMenuCheckboxItem>
					))}
					{folderOf[projectId] && (
						<ContextMenuItem onClick={() => moveTo([projectId], null)}>Take out of folder</ContextMenuItem>
					)}
				</ContextMenuSubContent>
			</ContextMenuSub>
			<ContextMenuItem icon={<HugeiconsIcon icon={Clock01Icon} />} onClick={onVersions}>
				Version history…
			</ContextMenuItem>
			<TemplateContextItem projectId={projectId} />
		</>
	);
}

function describeVersion(version: VersionSummary): string {
	if (version.label) return version.label;
	if (version.kind === "auto") return "Automatic copy";
	if (version.kind === "restore") return "Before restoring";
	return "Saved version";
}

/** Lists a project's saved versions; restore one, or save the current state by name. */
export function VersionHistoryDialog({
	projectId,
	projectName,
	isOpen,
	onOpenChange,
}: {
	projectId: string;
	projectName: string;
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const editor = useEditor();
	const [versions, setVersions] = useState<VersionSummary[] | null>(null);
	const [label, setLabel] = useState("");
	const [confirming, setConfirming] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const refresh = () =>
		listVersions(projectId)
			.then(setVersions)
			.catch(() => setVersions([]));

	useEffect(() => {
		if (!isOpen) return;
		setVersions(null);
		setConfirming(null);
		void refresh();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isOpen, projectId]);

	const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

	return (
		<Dialog open={isOpen} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-lg">
				<DialogHeader>
					<DialogTitle>{`Version history, ${projectName}`}</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-3">
					<p className="text-muted-foreground text-xs">
						A copy of the edit is kept every 10 minutes while you work. Restoring keeps a copy of the current state first,
						so nothing is lost. Media files are shared, not copied.
					</p>
					<form
						className="flex gap-2"
						onSubmit={async (e) => {
							e.preventDefault();
							setBusy(true);
							try {
								await saveNamedVersion(projectId, label);
								setLabel("");
								toast.success("Version saved");
								await refresh();
							} catch (error) {
								toast.error("Couldn't save the version", { description: error instanceof Error ? error.message : undefined });
							} finally {
								setBusy(false);
							}
						}}
					>
						<Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name this version (optional)" />
						<Button type="submit" disabled={busy}>
							Save now
						</Button>
					</form>
					<div className="flex max-h-80 flex-col gap-1 overflow-y-auto" data-version-list>
						{versions === null ? (
							<p className="text-muted-foreground py-4 text-center text-sm">Loading…</p>
						) : versions.length === 0 ? (
							<p className="text-muted-foreground py-4 text-center text-sm">
								No versions yet. They appear as you edit, or save one now.
							</p>
						) : (
							versions.map((version) => (
								<div key={version.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
									<div className="flex min-w-0 flex-1 flex-col">
										<span className="truncate text-sm">{describeVersion(version)}</span>
										<span className="text-muted-foreground text-xs">
											{`${formatter.format(new Date(version.savedAt))}, ${version.clips} clips`}
										</span>
									</div>
									{confirming === version.id ? (
										<>
											<Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
												Cancel
											</Button>
											<Button
												size="sm"
												disabled={busy}
												onClick={async () => {
													setBusy(true);
													try {
														await restoreVersion(version.id);
														await editor.project.loadAllProjects();
														toast.success("Version restored", {
															description: "The state before it is kept as “Before restoring”.",
														});
														onOpenChange(false);
													} catch (error) {
														toast.error("Couldn't restore", { description: error instanceof Error ? error.message : undefined });
													} finally {
														setBusy(false);
													}
												}}
											>
												Yes, restore
											</Button>
										</>
									) : (
										<Button size="sm" variant="outline" onClick={() => setConfirming(version.id)}>
											Restore
										</Button>
									)}
								</div>
							))
						)}
					</div>
				</DialogBody>
				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
