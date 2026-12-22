// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useState } from "react";
import { Copy01Icon, Delete02Icon, Edit02Icon, Layers01Icon, PlusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEditor } from "@/editor/use-editor";
import { getLanguage } from "@/i18n/language";
import type { TScene } from "@/timeline";
import { calculateTotalDuration } from "@/timeline";
import { canDeleteScene } from "@/timeline/scenes";
import { cn } from "@/utils/ui";
import { mediaTimeToSeconds } from "@/wasm";

/** "Scene 2", or the next number that is free. */
export function nextSceneName(names: readonly string[], word: string): string {
	let number = names.length + 1;
	while (names.includes(`${word} ${number}`)) number += 1;
	return `${word} ${number}`;
}

function clock(scene: TScene): string {
	const seconds = Math.round(mediaTimeToSeconds({ time: calculateTotalDuration({ tracks: scene.tracks }) }));
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The scenes of the project: each is a timeline of its own, with the same media. */
export function ScenesMenu() {
	const editor = useEditor();
	const scenes = useEditor((e) => e.scenes.getScenes());
	const currentId = useEditor((e) => e.scenes.getActiveSceneOrNull()?.id);
	const current = scenes.find((scene) => scene.id === currentId);
	const [renaming, setRenaming] = useState<string | null>(null);

	const add = async (copyOf?: string) => {
		const word = getLanguage() === "ar" ? "المشهد" : "Scene";
		const sceneId = await editor.scenes.createScene({
			name: nextSceneName(scenes.map((scene) => scene.name), word),
			copyOf,
		});
		await editor.scenes.switchToScene({ sceneId });
	};
	const rename = async (scene: TScene, name: string) => {
		setRenaming(null);
		const wanted = name.trim();
		if (wanted && wanted !== scene.name) await editor.scenes.renameScene({ sceneId: scene.id, name: wanted });
	};
	const remove = async (scene: TScene) => {
		await editor.scenes.deleteScene({ sceneId: scene.id });
		toast.success("Scene deleted", { description: "Undo brings it back." });
	};

	return (
		<Popover onOpenChange={(isOpen) => !isOpen && setRenaming(null)}>
			<PopoverTrigger asChild>
				<Button variant="secondary" size="sm" className="h-7 max-w-44 gap-1.5 px-2.5 font-normal" aria-label="Scenes" title="Scenes">
					<HugeiconsIcon icon={Layers01Icon} className="size-4" />
					<span className="truncate leading-5">{current?.name ?? "Scenes"}</span>
				</Button>
			</PopoverTrigger>
			<PopoverContent align="center" className="w-80 p-2" data-rtl-region data-scenes>
				<p className="text-muted-foreground px-2 pt-1 pb-2 text-xs">
					Each scene is a timeline of its own, with the same media. The open one is exported.
				</p>
				<ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
					{scenes.map((scene) => (
						<li key={scene.id} className={cn("flex items-center rounded-md", scene.id === currentId ? "bg-accent" : "hover:bg-accent/60")}>
							{renaming === scene.id ? (
								<Input
									autoFocus
									defaultValue={scene.name}
									aria-label="Scene name"
									dir="auto"
									className="m-1 h-8 flex-1"
									onFocus={(event) => event.currentTarget.select()}
									onBlur={(event) => void rename(scene, event.currentTarget.value)}
									onKeyDown={(event) => {
										if (event.key === "Enter") event.currentTarget.blur();
										if (event.key !== "Escape") return;
										event.stopPropagation();
										event.currentTarget.value = scene.name;
										event.currentTarget.blur();
									}}
								/>
							) : (
								<button
									type="button"
									aria-current={scene.id === currentId ? "true" : undefined}
									className="focus-visible:ring-ring flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset"
									onClick={() => void editor.scenes.switchToScene({ sceneId: scene.id })}
								>
									<HugeiconsIcon icon={Tick02Icon} className={cn("size-4 shrink-0", scene.id !== currentId && "invisible")} />
									<span className="truncate leading-6">{scene.name}</span>
									<span className="text-muted-foreground ms-auto text-xs tabular-nums">{clock(scene)}</span>
								</button>
							)}
							<SceneTool label="Rename" icon={Edit02Icon} onClick={() => setRenaming(scene.id)} />
							<SceneTool label="Duplicate" icon={Copy01Icon} onClick={() => void add(scene.id)} />
							<SceneTool label="Delete" icon={Delete02Icon} disabled={!canDeleteScene({ scene }).canDelete} onClick={() => void remove(scene)} />
						</li>
					))}
				</ul>
				<Button variant="secondary" size="sm" className="mt-2 h-8 w-full gap-1.5" onClick={() => void add()}>
					<HugeiconsIcon icon={PlusSignIcon} className="size-4" />
					New scene
				</Button>
			</PopoverContent>
		</Popover>
	);
}

function SceneTool({
	label,
	icon,
	disabled,
	onClick,
}: {
	label: string;
	icon: typeof Copy01Icon;
	disabled?: boolean;
	onClick: () => void;
}) {
	return (
		<Button
			variant="text"
			size="icon"
			aria-label={label}
			title={label}
			disabled={disabled}
			className="text-muted-foreground hover:text-foreground size-8 shrink-0"
			onClick={onClick}
		>
			<HugeiconsIcon icon={icon} className="size-4" />
		</Button>
	);
}
