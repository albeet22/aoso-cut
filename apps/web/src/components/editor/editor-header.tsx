"use client";

import { PROJECTS_HREF } from "@/app-target";
import { Button } from "../ui/button";
import { useRef, useState } from "react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { RenameProjectDialog } from "@/project/components/rename-project-dialog";
import { DeleteProjectDialog } from "@/project/components/delete-project-dialog";
import { useRouter } from "next/navigation";
import { ExportButton } from "./export-button";
import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import { ArrowTurnBackwardIcon, ArrowTurnForwardIcon, CommandIcon, Logout05Icon } from "@hugeicons/core-free-icons";
import { SearchEverythingButton } from "@/search/search-everything";
import { HugeiconsIcon } from "@hugeicons/react";
import { ShortcutsDialog } from "@/actions/components/shortcuts-dialog";
import { cn } from "@/utils/ui";
import { invokeAction } from "@/actions";
import { LogoMark } from "@/components/logo-mark";
import { AboutDialog, PreferenceItems } from "@/components/app-preferences";

export function EditorHeader() {
	return (
		<header className="bg-background border-well flex h-12 shrink-0 items-center justify-between border-b-2 ps-2 pe-2.5 max-[820px]:h-14">
			<div className="flex min-w-0 items-center gap-0.5">
				<ProjectDropdown />
				<EditableProjectName />
			</div>
			<nav className="flex shrink-0 items-center gap-1">
				{/* On phones undo and redo sit under the preview, by the thumb. */}
				<span className="contents max-[820px]:hidden">
					<HistoryButtons />
				</span>
				<SearchEverythingButton className="size-9" />
				<span className="w-1.5" />
				<ExportButton />
			</nav>
		</header>
	);
}

function HistoryButtons() {
	const canUndo = useEditor((e) => e.command.canUndo());
	const canRedo = useEditor((e) => e.command.canRedo());
	return (
		<span className="flex items-center" dir="ltr">
			<Button variant="text" size="icon" className="size-9" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={() => invokeAction("undo")}>
				<HugeiconsIcon icon={ArrowTurnBackwardIcon} className="!size-[1.15rem]" />
			</Button>
			<Button variant="text" size="icon" className="size-9" aria-label="Redo" title="Redo" disabled={!canRedo} onClick={() => invokeAction("redo")}>
				<HugeiconsIcon icon={ArrowTurnForwardIcon} className="!size-[1.15rem]" />
			</Button>
		</span>
	);
}

function ProjectDropdown() {
	const [openDialog, setOpenDialog] = useState<
		"delete" | "rename" | "shortcuts" | "about" | null
	>(null);
	const [isExiting, setIsExiting] = useState(false);
	const router = useRouter();
	const editor = useEditor();
	const activeProject = useEditor((e) => e.project.getActive());

	const handleExit = async () => {
		if (isExiting) return;
		setIsExiting(true);

		try {
			await editor.project.prepareExit();
			editor.project.closeProject();
		} catch (error) {
			console.error("Failed to prepare project exit:", error);
		} finally {
			editor.project.closeProject();
			router.push(PROJECTS_HREF);
		}
	};

	const handleSaveProjectName = async (newName: string) => {
		if (
			activeProject &&
			newName.trim() &&
			newName !== activeProject.metadata.name
		) {
			try {
				await editor.project.renameProject({
					id: activeProject.metadata.id,
					name: newName.trim(),
				});
			} catch (error) {
				toast.error("Failed to rename project", {
					description:
						error instanceof Error ? error.message : "Please try again",
				});
			} finally {
				setOpenDialog(null);
			}
		}
	};

	const handleDeleteProject = async () => {
		if (activeProject) {
			try {
				await editor.project.deleteProjects({
					ids: [activeProject.metadata.id],
				});
				router.push(PROJECTS_HREF);
			} catch (error) {
				toast.error("Failed to delete project", {
					description:
						error instanceof Error ? error.message : "Please try again",
				});
			} finally {
				setOpenDialog(null);
			}
		}
	};

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="ghost" size="icon" className="size-9 rounded-md max-[820px]:size-10" aria-label="AOSO CUT menu" title="AOSO CUT menu" data-app-menu>
						<LogoMark className="!size-6" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="z-100 w-56" data-rtl-region>
					<DropdownMenuItem
						onClick={handleExit}
						disabled={isExiting}
						icon={<HugeiconsIcon icon={Logout05Icon} />}
					>
						Exit project
					</DropdownMenuItem>

					<DropdownMenuItem
						onClick={() => setOpenDialog("shortcuts")}
						icon={<HugeiconsIcon icon={CommandIcon} />}
					>
						Shortcuts
					</DropdownMenuItem>

					<DropdownMenuSeparator />

					<PreferenceItems onAbout={() => setOpenDialog("about")} />
				</DropdownMenuContent>
			</DropdownMenu>
			<AboutDialog open={openDialog === "about"} onOpenChange={(isOpen) => setOpenDialog(isOpen ? "about" : null)} />
			<RenameProjectDialog
				isOpen={openDialog === "rename"}
				onOpenChange={(isOpen) => setOpenDialog(isOpen ? "rename" : null)}
				onConfirm={(newName) => handleSaveProjectName(newName)}
				projectName={activeProject?.metadata.name || ""}
			/>
			<DeleteProjectDialog
				isOpen={openDialog === "delete"}
				onOpenChange={(isOpen) => setOpenDialog(isOpen ? "delete" : null)}
				onConfirm={handleDeleteProject}
				projectNames={[activeProject?.metadata.name || ""]}
			/>
			<ShortcutsDialog
				isOpen={openDialog === "shortcuts"}
				onOpenChange={(isOpen) => setOpenDialog(isOpen ? "shortcuts" : null)}
			/>
		</>
	);
}

function EditableProjectName() {
	const editor = useEditor();
	const activeProject = useEditor((e) => e.project.getActive());
	const [isEditing, setIsEditing] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const originalNameRef = useRef("");

	const projectName = activeProject?.metadata.name || "";

	const startEditing = () => {
		if (isEditing) return;
		originalNameRef.current = projectName;
		setIsEditing(true);

		requestAnimationFrame(() => {
			inputRef.current?.select();
		});
	};

	const saveEdit = async () => {
		if (!inputRef.current || !activeProject) return;
		const newName = inputRef.current.value.trim();
		setIsEditing(false);

		if (!newName) {
			inputRef.current.value = originalNameRef.current;
			return;
		}

		if (newName !== originalNameRef.current) {
			try {
				await editor.project.renameProject({
					id: activeProject.metadata.id,
					name: newName,
				});
			} catch (error) {
				toast.error("Failed to rename project", {
					description:
						error instanceof Error ? error.message : "Please try again",
				});
			}
		}
	};

	const handleKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === "Enter") {
			event.preventDefault();
			inputRef.current?.blur();
		} else if (event.key === "Escape") {
			event.preventDefault();
			if (inputRef.current) {
				inputRef.current.value = originalNameRef.current;
				inputRef.current.setSelectionRange(0, 0);
			}
			setIsEditing(false);
			inputRef.current?.blur();
		}
	};

	return (
		<input
			ref={inputRef}
			type="text"
			defaultValue={projectName}
			readOnly={!isEditing}
			onClick={startEditing}
			onBlur={saveEdit}
			onKeyDown={handleKeyDown}
			style={{ fieldSizing: "content" }}
			className={cn(
				"h-8 min-w-0 max-w-[24rem] cursor-pointer truncate rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-accent max-[820px]:max-w-[38vw] max-[820px]:text-base",
				isEditing && "ring-1 ring-ring cursor-text hover:bg-transparent",
			)}
		/>
	);
}
