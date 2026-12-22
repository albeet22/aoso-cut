"use client";

// Defines the phone's Back button handling (closes open dialogs here).
import "@/android/back";
import { IS_ANDROID_APP, editorHref } from "@/app-target";
import { getAndroid } from "@/android/bridge";
import { getDesktop } from "@/desktop/bridge";
import { ProjectPhoneShareDialog, useProjectPhoneShare } from "@/project/components/project-phone-share";
import Image from "next/image";
import Link from "next/link";
import type { KeyboardEvent, MouseEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { MigrationDialog } from "@/project/components/migration-dialog";
import { StoragePersistenceDialog } from "@/services/storage/components/storage-persistence-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useEditor } from "@/editor/use-editor";
import { useProjectsStore } from "./store";
import { organizeProjects, useProjectOrganizer } from "@/project/organizer";
import { FolderBar, OrganizeContextItems, OrganizeDropdownItems, VersionHistoryDialog } from "@/project/components/organizer";
import type {
	TProjectMetadata,
	TProjectSortKey,
	TProjectSortOption,
} from "@/project/types";
import { formatTimecode, mediaTimeToSeconds } from "opencut-wasm";
import { formatDate } from "@/utils/date";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	GridViewIcon,
	LeftToRightListDashIcon,
	Search01Icon,
	MoreHorizontalIcon,
	Delete02Icon,
	Copy01Icon,
	Edit03Icon,
	ArrowDown02Icon,
	InformationCircleIcon,
	FloppyDiskIcon,
	FolderOpenIcon,
	PinIcon,
} from "@hugeicons/core-free-icons";
import {
	BACKUP_EXTENSION,
	restoreProjectBackup,
	saveProjectBackup,
} from "@/project/backup";
import { MediaToolIcon } from "@/components/editor/tool-icons";
import { LogoMark } from "@/components/logo-mark";
import { AboutDialog, PreferenceItems } from "@/components/app-preferences";
import { NewProjectFrames } from "@/project/components/new-project-frames";
import { Label } from "@/components/ui/label";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteProjectDialog } from "@/project/components/delete-project-dialog";
import { ProjectInfoDialog } from "@/project/components/project-info-dialog";
import { RenameProjectDialog } from "@/project/components/rename-project-dialog";
import { cn } from "@/utils/ui";
const formatProjectDuration = ({
	duration,
}: {
	duration: number | undefined;
}): string | null => {
	if (duration === undefined) {
		return null;
	}

	const durationSeconds = mediaTimeToSeconds({ time: duration });
	const format = durationSeconds >= 3600 ? "HH:MM:SS" : "MM:SS";
	return formatTimecode({ time: duration, format }) ?? "";
};

const VIEW_MODE_OPTIONS = [
	{ mode: "grid" as const, icon: GridViewIcon, label: "Grid view" },
	{ mode: "list" as const, icon: LeftToRightListDashIcon, label: "List view" },
];

export default function ProjectsPage() {
	const { searchQuery, sortKey, sortOrder, viewMode } = useProjectsStore();
	const editor = useEditor();
	const sortOption: TProjectSortOption = `${sortKey}-${sortOrder}`;

	const isLoading = useEditor((e) => e.project.getIsLoading());
	const isInitialized = useEditor((e) => e.project.getIsInitialized());
	const filteredProjects = useEditor((e) =>
		e.project.getFilteredAndSortedProjects({ searchQuery, sortOption }),
	);
	const { view, folderOf, pinned, folders, templates } = useProjectOrganizer();
	const projectsToDisplay = organizeProjects(filteredProjects, { view, folderOf, pinned, templates });
	const folderCounts = {
		all: filteredProjects.filter((p) => !templates.includes(p.id)).length,
		templates: filteredProjects.filter((p) => templates.includes(p.id)).length,
		pinned: filteredProjects.filter((p) => pinned.includes(p.id)).length,
		byFolder: Object.fromEntries(
			folders.map((f) => [f.id, filteredProjects.filter((p) => folderOf[p.id] === f.id).length]),
		),
	};

	useEffect(() => {
		if (!editor.project.getIsInitialized()) {
			editor.project.loadAllProjects();
		}
	}, [editor.project]);

	const hasAny = filteredProjects.length > 0 || folders.length > 0;
	const isReady = isInitialized && !isLoading;
	const isEmpty = isReady && !searchQuery && !hasAny;

	return (
		<div
			className="bg-background flex min-h-screen flex-col"
			style={{ paddingTop: "var(--app-top)", paddingBottom: "var(--app-bottom)" }}
			data-rtl-region
		>
			<MigrationDialog />
			<StoragePersistenceDialog />
			<ProjectPhoneShareDialog />
			<ProjectsHeader showSearch={!isEmpty} />
			<div className={cn("bg-well px-8 py-7 max-[820px]:px-4 max-[820px]:py-5", isEmpty && "flex flex-1 flex-col justify-center pb-[18vh]")}>
				<NewProjectFrames first={isEmpty} />
			</div>
			{!isEmpty && (
				<main className="flex flex-col gap-5 px-8 pt-5 pb-10 max-[820px]:px-4">
					<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
						{isReady && hasAny ? <FolderBar counts={folderCounts} /> : <span className="h-8" />}
						<ProjectsToolbar projectIds={projectsToDisplay.map((p) => p.id)} />
					</div>
					{!isReady ? (
						<ProjectsSkeleton />
					) : projectsToDisplay.length === 0 && filteredProjects.length > 0 ? (
						<p className="text-muted-foreground py-10 text-sm">
							{view === "pinned"
								? "Nothing pinned yet. Open a project's menu and choose Pin to top."
								: view === "templates"
									? "No templates yet. Open a project's menu and choose Save as template."
									: "This folder is empty. Open a project's menu and choose Move to folder."}
						</p>
					) : projectsToDisplay.length === 0 ? (
						<NothingFound />
					) : (
						<div
							className={
								viewMode === "grid"
									? "grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-5 gap-y-7 max-[820px]:grid-cols-2 max-[820px]:gap-x-3 max-[820px]:gap-y-5"
									: "flex flex-col"
							}
						>
							{projectsToDisplay.map((project) => (
								<ProjectItem
									key={project.id}
									project={project}
									allProjectIds={projectsToDisplay.map((p) => p.id)}
								/>
							))}
						</div>
					)}
				</main>
			)}
		</div>
	);
}

function ProjectsHeader({ showSearch }: { showSearch: boolean }) {
	const [aboutOpen, setAboutOpen] = useState(false);
	return (
		<header className="bg-background sticky top-0 z-20 flex h-14 items-center justify-between gap-3 px-5 max-[820px]:px-1.5">
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="ghost" className="h-10 gap-2.5 rounded-md px-3 text-base font-semibold" aria-label="AOSO CUT menu" data-app-menu>
						<LogoMark className="!size-6" />
						<span translate="no" data-no-translate className={cn(showSearch && "max-[480px]:hidden")}>AOSO CUT</span>
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-56" data-rtl-region>
					<PreferenceItems onAbout={() => setAboutOpen(true)} />
				</DropdownMenuContent>
			</DropdownMenu>
			<AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />
			<div className="flex min-w-0 items-center gap-2">
				{showSearch && <SearchBar />}
				<OpenBackupButton />
			</div>
		</header>
	);
}

const SORT_LABELS: Record<TProjectSortKey, string> = {
	createdAt: "Created",
	updatedAt: "Modified",
	name: "Name",
	duration: "Duration",
};

function ProjectsToolbar({ projectIds }: { projectIds: string[] }) {
	const {
		selectedProjectIds,
		sortKey,
		sortOrder,
		setSortOrder,
		setSelectedProjects,
		clearSelectedProjects,
		viewMode,
		setViewMode,
		isHydrated,
	} = useProjectsStore();

	const selectedProjectCount = selectedProjectIds.length;
	const isAllSelected =
		projectIds.length > 0 && selectedProjectCount === projectIds.length;
	const hasSomeSelected =
		selectedProjectCount > 0 && selectedProjectCount < projectIds.length;

	const handleSelectAll = ({ checked }: { checked: boolean }) => {
		if (checked) {
			setSelectedProjects({ projectIds });
			return;
		}
		clearSelectedProjects();
	};

	return (
		<div className="flex items-center gap-1">
			{selectedProjectCount > 0 ? <ProjectActions /> : null}
			<Label
				className="text-muted-foreground me-1 flex cursor-pointer items-center gap-2 px-2"
				htmlFor="select-all-projects"
			>
				<Checkbox
					className="size-4"
					id="select-all-projects"
					checked={
						isAllSelected ? true : hasSomeSelected ? "indeterminate" : false
					}
					onCheckedChange={(checked) =>
						handleSelectAll({ checked: checked === true })
					}
				/>
				<span className="max-[820px]:hidden">Select all</span>
			</Label>
			<SortDropdown>
				<Button variant="ghost" className="text-muted-foreground px-2">
					{SORT_LABELS[sortKey]}
				</Button>
			</SortDropdown>
			<Button
				variant="ghost"
				size="icon"
				className="text-muted-foreground"
				onClick={() =>
					setSortOrder({
						sortOrder: sortOrder === "asc" ? "desc" : "asc",
					})
				}
				aria-label={`Sort ${sortOrder === "asc" ? "ascending" : "descending"}`}
			>
				<HugeiconsIcon
					icon={ArrowDown02Icon}
					className={sortOrder === "asc" ? "rotate-180" : ""}
				/>
			</Button>
			{VIEW_MODE_OPTIONS.map(({ mode, icon, label }) => (
				<Button
					key={mode}
					variant="ghost"
					size="icon"
					className={cn(isHydrated && viewMode === mode ? "bg-accent" : "text-muted-foreground")}
					onClick={() => setViewMode({ viewMode: mode })}
					aria-label={label}
					aria-pressed={isHydrated && viewMode === mode}
				>
					<HugeiconsIcon icon={icon} />
				</Button>
			))}
		</div>
	);
}

function SearchBar() {
	const { searchQuery, setSearchQuery } = useProjectsStore();

	return (
		<div className="relative min-w-0">
			<HugeiconsIcon
				icon={Search01Icon}
				className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
				aria-hidden="true"
			/>
			<Input
				placeholder="Search projects"
				value={searchQuery}
				onChange={(event) => setSearchQuery({ query: event.target.value })}
				className="h-9 w-64 ps-9 max-[820px]:w-full"
			/>
		</div>
	);
}

const PROJECT_ACTIONS = [
	{
		id: "duplicate",
		label: "Duplicate",
		icon: Copy01Icon,
		variant: "outline" as const,
	},
	{
		id: "delete",
		label: "Delete",
		icon: Delete02Icon,
		variant: "destructive-foreground" as const,
	},
] as const;

async function deleteProjects({
	editor,
	ids,
}: {
	editor: EditorCore;
	ids: string[];
}) {
	await editor.project.deleteProjects({ ids });
}

async function duplicateProjects({
	editor,
	ids,
}: {
	editor: EditorCore;
	ids: string[];
}) {
	await editor.project.duplicateProjects({ ids });
}

async function renameProject({
	editor,
	id,
	name,
}: {
	editor: EditorCore;
	id: string;
	name: string;
}) {
	await editor.project.renameProject({ id, name });
}

function ProjectActions() {
	const editor = useEditor();
	const { selectedProjectIds, clearSelectedProjects } = useProjectsStore();
	const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

	const savedProjects = editor.project.getSavedProjects();
	const selectedProjectNames = savedProjects
		.filter((project) => selectedProjectIds.includes(project.id))
		.map((project) => project.name);

	const handleDuplicate = async () => {
		await duplicateProjects({ editor, ids: selectedProjectIds });
		clearSelectedProjects();
	};

	const handleDeleteClick = () => {
		setIsDeleteDialogOpen(true);
	};

	const handleDeleteConfirm = async () => {
		await deleteProjects({ editor, ids: selectedProjectIds });
		clearSelectedProjects();
		setIsDeleteDialogOpen(false);
	};

	const actionHandlers: Record<string, () => void> = {
		duplicate: handleDuplicate,
		delete: handleDeleteClick,
	};

	return (
		<>
			<div className="flex items-center gap-1 pe-2">
				<div className="hidden items-center gap-1 sm:flex">
					{PROJECT_ACTIONS.map((action) => (
						<Button
							key={action.id}
							size="icon"
							variant={action.variant}
							className="size-8"
							aria-label={action.label}
							title={action.label}
							onClick={actionHandlers[action.id]}
						>
							<HugeiconsIcon icon={action.icon} />
						</Button>
					))}
				</div>

				<DropdownMenu>
					<DropdownMenuTrigger asChild className="sm:hidden">
						<Button size="icon" variant="outline" className="size-8" aria-label="More">
							<HugeiconsIcon icon={MoreHorizontalIcon} />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						{PROJECT_ACTIONS.map((action) => (
							<DropdownMenuItem
								key={action.id}
								variant={action.id === "delete" ? "destructive" : undefined}
								onClick={actionHandlers[action.id]}
							>
								<HugeiconsIcon icon={action.icon} />
								{action.label}
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			</div>

			<DeleteProjectDialog
				isOpen={isDeleteDialogOpen}
				onOpenChange={setIsDeleteDialogOpen}
				projectNames={selectedProjectNames}
				onConfirm={handleDeleteConfirm}
			/>
		</>
	);
}

function SortDropdown({ children }: { children: React.ReactNode }) {
	const { sortKey, setSortKey } = useProjectsStore();

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
			<DropdownMenuContent className="w-48" align="center">
				<DropdownMenuCheckboxItem
					checked={sortKey === "createdAt"}
					onCheckedChange={() => setSortKey({ sortKey: "createdAt" })}
				>
					Created
				</DropdownMenuCheckboxItem>
				<DropdownMenuCheckboxItem
					checked={sortKey === "updatedAt"}
					onCheckedChange={() => setSortKey({ sortKey: "updatedAt" })}
				>
					Modified
				</DropdownMenuCheckboxItem>
				<DropdownMenuCheckboxItem
					checked={sortKey === "name"}
					onCheckedChange={() => setSortKey({ sortKey: "name" })}
				>
					Name
				</DropdownMenuCheckboxItem>
				<DropdownMenuCheckboxItem
					checked={sortKey === "duration"}
					onCheckedChange={() => setSortKey({ sortKey: "duration" })}
				>
					Duration
				</DropdownMenuCheckboxItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** Saves a project and its media into one .aosocut file the user picks. */
async function backupProject({ projectId, name }: { projectId: string; name: string }) {
	const toastId = toast.loading(`Saving backup of ${name}… 0%`);
	try {
		const saved = await saveProjectBackup({
			projectId,
			onProgress: (progress) =>
				toast.loading(`Saving backup of ${name}… ${Math.round(progress * 100)}%`, {
					id: toastId,
				}),
		});
		if (saved && saved.onPhone) {
			const onPhone = saved.onPhone;
			toast.success("Project saved on the phone", {
				id: toastId,
				description: `${onPhone.where}. Share it to your computer, then use "Open backup" there.`,
				duration: 12000,
				action: {
					label: "Share",
					onClick: () => void getAndroid()?.share({ name: onPhone.name, mime: "application/octet-stream" }).catch(() => {}),
				},
			});
		} else if (saved) {
			toast.success("Backup saved", {
				id: toastId,
				description: "Open it from \"Open backup\" to restore the project.",
				...(saved.path && getDesktop()?.share
					? { duration: 12000, action: { label: "Send to phone", onClick: () => useProjectPhoneShare.getState().open(saved.path as string) } }
					: {}),
			});
		} else {
			toast.dismiss(toastId);
		}
	} catch (error) {
		console.error("Backup failed:", error);
		toast.error("Couldn't save the backup", {
			id: toastId,
			description: error instanceof Error ? error.message : undefined,
		});
	}
}

function OpenBackupButton() {
	const editor = useEditor();
	const savedProjects = useEditor((e) => e.project.getSavedProjects());
	const [isBusy, setIsBusy] = useState(false);

	const handleFile = async (file: File | undefined) => {
		if (!file) return;
		setIsBusy(true);
		const toastId = toast.loading("Opening backup… 0%");
		try {
			await restoreProjectBackup({
				file,
				existingNames: savedProjects.map((project) => project.name),
				onProgress: (progress) =>
					toast.loading(`Opening backup… ${Math.round(progress * 100)}%`, {
						id: toastId,
					}),
			});
			await editor.project.loadAllProjects();
			toast.success("Project restored", { id: toastId });
		} catch (error) {
			console.error("Restore failed:", error);
			toast.error("Couldn't open the backup", {
				id: toastId,
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setIsBusy(false);
		}
	};

	return (
		<Button asChild variant="ghost" className="h-9 shrink-0 gap-2 px-3" disabled={isBusy}>
			<label className="cursor-pointer" title="Open backup">
				<HugeiconsIcon icon={FolderOpenIcon} className="size-4" />
				<span className="hidden text-sm md:block">Open backup</span>
				<input
					type="file"
					// Phones often don't know the .aosocut type, so every file is offered there.
					accept={IS_ANDROID_APP ? undefined : BACKUP_EXTENSION}
					className="hidden"
					disabled={isBusy}
					onChange={(event) => {
						void handleFile(event.target.files?.[0]);
						event.target.value = "";
					}}
				/>
			</label>
		</Button>
	);
}

function ProjectItem({
	project,
	allProjectIds,
}: {
	project: TProjectMetadata;
	allProjectIds: string[];
}) {
	const {
		selectedProjectIds,
		viewMode,
		setProjectSelected,
		selectProjectRange,
	} = useProjectsStore();
	const selectedProjectIdSet = new Set(selectedProjectIds);
	const isSelected = selectedProjectIdSet.has(project.id);
	const selectedProjectCount = selectedProjectIds.length;
	const [isDropdownOpen, setIsDropdownOpen] = useState(false);
	const [isRenameDialogOpen, setIsRenameDialogOpen] = useState(false);
	const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
	const [isInfoDialogOpen, setIsInfoDialogOpen] = useState(false);
	const [isVersionsOpen, setIsVersionsOpen] = useState(false);
	const isPinned = useProjectOrganizer((state) => state.pinned.includes(project.id));
	const editor = useEditor();
	const durationLabel = formatProjectDuration({ duration: project.duration });
	const isMultiSelect = selectedProjectCount > 1;
	const isGridView = viewMode === "grid";

	const handleRename = () => setIsRenameDialogOpen(true);
	const handleDuplicate = async () => {
		await duplicateProjects({ editor, ids: [project.id] });
	};
	const handleDeleteClick = () => setIsDeleteDialogOpen(true);
	const handleInfoClick = () => setIsInfoDialogOpen(true);
	const handleBackup = () => backupProject({ projectId: project.id, name: project.name });
	const handleDeleteConfirm = async () => {
		await deleteProjects({ editor, ids: [project.id] });
		setIsDeleteDialogOpen(false);
	};

	const handleCheckboxChange = ({
		checked,
		shiftKey,
	}: {
		checked: boolean;
		shiftKey: boolean;
	}) => {
		if (shiftKey && checked) {
			selectProjectRange({ projectId: project.id, allProjectIds });
			return;
		}
		setProjectSelected({ projectId: project.id, isSelected: checked });
	};

	const gridContent = (
		<div className="flex flex-col gap-2.5">
			<div className={cn("bg-well relative aspect-video overflow-hidden rounded-sm", isSelected && "outline-foreground outline-2 outline-offset-2")}>
				{project.thumbnail ? (
					// Whole, not cropped: a vertical video looks vertical.
					<Image src={project.thumbnail} alt="Project thumbnail" fill className="object-contain" />
				) : (
					<div className="flex size-full items-center justify-center">
						<MediaToolIcon className="text-muted-foreground/60 size-9 shrink-0" />
					</div>
				)}
				{isPinned && (
					<div className="absolute start-2 bottom-2 rounded-[3px] bg-black/70 p-1 text-white" title="Pinned">
						<HugeiconsIcon icon={PinIcon} className="size-3.5" />
					</div>
				)}
			</div>
			<div className="flex flex-col">
				<h3 className="truncate text-sm font-semibold">{project.name}</h3>
				<div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
					<span className="truncate">{formatDate({ date: project.createdAt })}</span>
					{durationLabel && <span className="tabular-nums" dir="ltr">{durationLabel}</span>}
				</div>
			</div>
		</div>
	);

	const listRowContent = (
		<div className="flex items-center gap-3 flex-1 min-w-0">
			<div className="bg-well relative h-10 w-[4.5rem] rounded-[3px] overflow-hidden shrink-0">
				{project.thumbnail ? (
					<Image
						src={project.thumbnail}
						alt="Project thumbnail"
						fill
						className="object-contain"
					/>
				) : (
					<div className="flex size-full items-center justify-center">
						<MediaToolIcon className="text-muted-foreground size-5 shrink-0" />
					</div>
				)}
			</div>

			<h3 className="group-hover:text-foreground/90 text-sm font-medium truncate flex-1 min-w-0">
				{isPinned && <HugeiconsIcon icon={PinIcon} className="me-1 inline size-3.5" />}
				{project.name}
			</h3>

			<span className="text-muted-foreground text-sm shrink-0 hidden sm:block">
				{durationLabel}
			</span>

			<span className="text-muted-foreground text-sm shrink-0 w-auto pl-8 text-right hidden xs:block">
				{formatDate({ date: project.createdAt })}
			</span>
		</div>
	);

	const listContent = (
		<div
			className={`flex items-center gap-4 py-2.5 px-2 border-b ${
				isSelected ? "bg-accent" : ""
			}`}
		>
			<Checkbox
				checked={isSelected}
				onMouseDown={(event) => event.preventDefault()}
				onClick={(event) => {
					handleCheckboxChange({
						checked: !isSelected,
						shiftKey: event.shiftKey,
					});
				}}
				onCheckedChange={() => {}}
				className="size-5 shrink-0"
			/>

			<Link href={editorHref(project.id)} className="flex-1 min-w-0">
				{listRowContent}
			</Link>

			{!isMultiSelect && (
				<ProjectMenu
					isOpen={isDropdownOpen}
					onOpenChange={setIsDropdownOpen}
					variant="list"
					onRenameClick={handleRename}
					onDuplicateClick={handleDuplicate}
					onDeleteClick={handleDeleteClick}
					onInfoClick={handleInfoClick}
					onBackupClick={handleBackup}
					projectId={project.id}
					onVersionsClick={() => setIsVersionsOpen(true)}
				/>
			)}
		</div>
	);

	return (
		<>
			<ContextMenu>
				<ContextMenuTrigger asChild>
					<div className="group relative">
						{isGridView ? (
							<>
								<Link href={editorHref(project.id)} className="block">
									{gridContent}
								</Link>

								<Checkbox
									checked={isSelected}
									onMouseDown={(event) => event.preventDefault()}
									onClick={(event) => {
										handleCheckboxChange({
											checked: !isSelected,
											shiftKey: event.shiftKey,
										});
									}}
									onCheckedChange={() => {}}
									className={`absolute z-10 size-5 top-2 left-2 bg-background ${
										isSelected || isDropdownOpen
											? "opacity-100"
											: "opacity-0 group-hover:opacity-100"
									}`}
								/>

								{!isMultiSelect && (
									<ProjectMenu
										isOpen={isDropdownOpen}
										onOpenChange={setIsDropdownOpen}
										onRenameClick={handleRename}
										onDuplicateClick={handleDuplicate}
										onDeleteClick={handleDeleteClick}
										onInfoClick={handleInfoClick}
										onBackupClick={handleBackup}
										projectId={project.id}
										onVersionsClick={() => setIsVersionsOpen(true)}
									/>
								)}
							</>
						) : (
							listContent
						)}
					</div>
				</ContextMenuTrigger>
				<ProjectContextMenuContent
					onRenameClick={handleRename}
					onDuplicateClick={handleDuplicate}
					onDeleteClick={handleDeleteClick}
					onInfoClick={handleInfoClick}
					onBackupClick={handleBackup}
					projectId={project.id}
					onVersionsClick={() => setIsVersionsOpen(true)}
				/>
			</ContextMenu>

			<RenameProjectDialog
				isOpen={isRenameDialogOpen}
				onOpenChange={setIsRenameDialogOpen}
				projectName={project.name}
				onConfirm={async (newName) => {
					await renameProject({ editor, id: project.id, name: newName });
					setIsRenameDialogOpen(false);
				}}
			/>

			<DeleteProjectDialog
				isOpen={isDeleteDialogOpen}
				onOpenChange={setIsDeleteDialogOpen}
				projectNames={[project.name]}
				onConfirm={handleDeleteConfirm}
			/>

			<ProjectInfoDialog
				isOpen={isInfoDialogOpen}
				onOpenChange={setIsInfoDialogOpen}
				project={project}
			/>

			<VersionHistoryDialog
				projectId={project.id}
				projectName={project.name}
				isOpen={isVersionsOpen}
				onOpenChange={setIsVersionsOpen}
			/>
		</>
	);
}

function ProjectContextMenuContent({
	onRenameClick,
	onDuplicateClick,
	onDeleteClick,
	onInfoClick,
	onBackupClick,
	projectId,
	onVersionsClick,
}: {
	onRenameClick: () => void;
	onDuplicateClick: () => void;
	onDeleteClick: () => void;
	onInfoClick: () => void;
	onBackupClick: () => void;
	projectId: string;
	onVersionsClick: () => void;
}) {
	return (
		<ContextMenuContent>
			<ContextMenuItem
				icon={<HugeiconsIcon icon={Edit03Icon} />}
				onClick={onRenameClick}
			>
				Rename
			</ContextMenuItem>
			<ContextMenuItem
				icon={<HugeiconsIcon icon={Copy01Icon} />}
				onClick={onDuplicateClick}
			>
				Duplicate
			</ContextMenuItem>
			<ContextMenuItem
				icon={<HugeiconsIcon icon={InformationCircleIcon} />}
				onClick={onInfoClick}
			>
				Info
			</ContextMenuItem>
			<ContextMenuItem
				icon={<HugeiconsIcon icon={FloppyDiskIcon} />}
				onClick={onBackupClick}
			>
				Save backup…
			</ContextMenuItem>
			<OrganizeContextItems projectId={projectId} onVersions={onVersionsClick} />
			<ContextMenuSeparator />
			<ContextMenuItem
				variant="destructive"
				icon={<HugeiconsIcon icon={Delete02Icon} />}
				onClick={onDeleteClick}
			>
				Delete
			</ContextMenuItem>
		</ContextMenuContent>
	);
}

function ProjectMenu({
	isOpen,
	onOpenChange,
	variant = "grid",
	onRenameClick,
	onDuplicateClick,
	onDeleteClick,
	onInfoClick,
	onBackupClick,
	projectId,
	onVersionsClick,
}: {
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
	variant?: "grid" | "list";
	onRenameClick: () => void;
	onDuplicateClick: () => void;
	onDeleteClick: () => void;
	onInfoClick: () => void;
	onBackupClick: () => void;
	projectId: string;
	onVersionsClick: () => void;
}) {
	const handleMenuClick = ({
		event,
	}: {
		event: MouseEvent<HTMLButtonElement>;
	}) => {
		event.preventDefault();
		event.stopPropagation();
	};

	const handleMenuKeyDown = ({
		event,
	}: {
		event: KeyboardEvent<HTMLButtonElement>;
	}) => {
		if (event.key !== "Enter" && event.key !== " ") {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
	};

	const handleRename = () => {
		onRenameClick();
		onOpenChange(false);
	};

	const handleDuplicate = () => {
		onDuplicateClick();
		onOpenChange(false);
	};

	const handleDeleteClick = () => {
		onDeleteClick();
		onOpenChange(false);
	};

	const handleInfoClick = () => {
		onInfoClick();
		onOpenChange(false);
	};

	const isGrid = variant === "grid";

	return (
		<DropdownMenu open={isOpen} onOpenChange={onOpenChange}>
			<DropdownMenuTrigger asChild>
				<Button
					variant="background"
					className={
						isGrid
							? `absolute z-10 top-2 right-2 ${isOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"}`
							: "!bg-transparent !shadow-none"
					}
					size="icon"
					aria-label="Project menu"
					onClick={(event) =>
						handleMenuClick({
							event: event as unknown as MouseEvent<HTMLButtonElement>,
						})
					}
					onMouseDown={(event) => event.stopPropagation()}
					onKeyDown={(event) =>
						handleMenuKeyDown({
							event: event as unknown as KeyboardEvent<HTMLButtonElement>,
						})
					}
				>
					<HugeiconsIcon
						icon={MoreHorizontalIcon}
						className="text-foreground"
						aria-hidden="true"
					/>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent className="w-48" align="end">
				<DropdownMenuItem onClick={handleRename}>
					<HugeiconsIcon icon={Edit03Icon} />
					Rename
				</DropdownMenuItem>
				<DropdownMenuItem onClick={handleDuplicate}>
					<HugeiconsIcon icon={Copy01Icon} />
					Duplicate
				</DropdownMenuItem>
				<DropdownMenuItem onClick={handleInfoClick}>
					<HugeiconsIcon icon={InformationCircleIcon} />
					Info
				</DropdownMenuItem>
				<DropdownMenuItem
					onClick={() => {
						onBackupClick();
						onOpenChange(false);
					}}
				>
					<HugeiconsIcon icon={FloppyDiskIcon} />
					Save backup…
				</DropdownMenuItem>
				<OrganizeDropdownItems
					projectId={projectId}
					onVersions={() => {
						onVersionsClick();
						onOpenChange(false);
					}}
				/>
				<DropdownMenuItem variant="destructive" onClick={handleDeleteClick}>
					<HugeiconsIcon icon={Delete02Icon} />
					Delete
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function ProjectsSkeleton() {
	return (
		<div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-5 gap-y-7 max-[820px]:grid-cols-2 max-[820px]:gap-x-3">
			{Array.from({ length: 8 }, (_, index) => (
				<div key={index} className="flex flex-col gap-2.5">
					<Skeleton className="bg-accent aspect-video rounded-sm" />
					<Skeleton className="bg-accent h-4 w-1/2 rounded-sm" />
				</div>
			))}
		</div>
	);
}

function NothingFound() {
	const { searchQuery, setSearchQuery } = useProjectsStore();
	return (
		<div className="flex flex-col items-start gap-3 py-10">
			<p className="text-sm">{`No project is called "${searchQuery}".`}</p>
			<Button onClick={() => setSearchQuery({ query: "" })} variant="secondary">
				Clear search
			</Button>
		</div>
	);
}
