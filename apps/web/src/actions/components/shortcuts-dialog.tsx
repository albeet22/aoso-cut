"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ACTIONS, type TActionWithOptionalArgs } from "@/actions";
import type { ShortcutKey } from "@/actions/keybinding";
import { useKeybindingsStore } from "@/actions/keybindings-store";
import { buildPresetKeymap, KEYMAP_PRESETS, parseKeymapFile } from "@/actions/keymap-presets";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getPlatformAlternateKey, getPlatformSpecialKey } from "@/utils/platform";
import { cn } from "@/utils/ui";

type Recording = { action: TActionWithOptionalArgs; mode: "replace" | "add" };
type Conflict = { key: ShortcutKey; action: TActionWithOptionalArgs; existing: TActionWithOptionalArgs; mode: Recording["mode"] };

const KEY_NAMES: Record<string, string> = {
	left: "←",
	right: "→",
	up: "↑",
	down: "↓",
	space: "Space",
	home: "Home",
	end: "End",
	enter: "Enter",
	delete: "Delete",
	backspace: "Backspace",
	escape: "Esc",
	shift: "Shift",
};

function keyParts(key: string): string[] {
	return key.split("+").map((part) => {
		if (part === "ctrl") return getPlatformSpecialKey();
		if (part === "alt") return getPlatformAlternateKey();
		return KEY_NAMES[part] ?? part.toUpperCase();
	});
}

function describe(action: TActionWithOptionalArgs): string {
	return (ACTIONS as Record<string, { description: string }>)[action]?.description ?? action;
}

/** Every action that can have a key (actions needing extra data can't). */
const BINDABLE = (Object.entries(ACTIONS) as Array<[TActionWithOptionalArgs, { description: string; category: string; args?: unknown }]>)
	.filter(([, def]) => !def.args)
	.map(([action, def]) => ({ action, description: def.description, category: def.category }));

export function ShortcutsDialog({
	isOpen,
	onOpenChange,
}: {
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const {
		keybindings,
		updateKeybinding,
		removeKeybinding,
		getKeybindingString,
		getKeybindingsForAction,
		setIsRecording,
		resetToDefaults,
		importKeybindings,
		exportKeybindings,
	} = useKeybindingsStore();
	const [recording, setRecording] = useState<Recording | null>(null);
	const [conflict, setConflict] = useState<Conflict | null>(null);
	const [query, setQuery] = useState("");
	const fileInput = useRef<HTMLInputElement>(null);

	const keysByAction = useMemo(() => {
		const map = new Map<TActionWithOptionalArgs, ShortcutKey[]>();
		for (const [key, action] of keybindings) map.set(action, [...(map.get(action) ?? []), key]);
		return map;
	}, [keybindings]);

	const assign = (key: ShortcutKey, action: TActionWithOptionalArgs, mode: Recording["mode"]) => {
		if (mode === "replace") for (const old of getKeybindingsForAction(action)) removeKeybinding(old);
		updateKeybinding({ key, action });
	};

	useEffect(() => {
		if (!recording) return;
		const onKeyDown = (event: KeyboardEvent) => {
			event.preventDefault();
			event.stopPropagation();
			if (event.key === "Escape" && !event.ctrlKey && !event.shiftKey && !event.altKey) {
				setRecording(null);
				setIsRecording(false);
				return;
			}
			const key = getKeybindingString(event);
			if (!key) return;
			const existing = keybindings.get(key);
			setRecording(null);
			setIsRecording(false);
			if (existing && existing !== recording.action) {
				setConflict({ key, action: recording.action, existing, mode: recording.mode });
				return;
			}
			assign(key, recording.action, recording.mode);
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [recording, keybindings]);

	useEffect(() => {
		if (!isOpen) {
			setRecording(null);
			setConflict(null);
			setIsRecording(false);
		}
	}, [isOpen, setIsRecording]);

	const startRecording = (action: TActionWithOptionalArgs, mode: Recording["mode"]) => {
		setConflict(null);
		setRecording({ action, mode });
		setIsRecording(true);
	};

	const applyPreset = (id: string) => {
		importKeybindings(Object.fromEntries(buildPresetKeymap(id)));
		const preset = KEYMAP_PRESETS.find((p) => p.id === id);
		toast.success(`${preset?.name ?? "Layout"} keys applied`);
	};

	const exportFile = () => {
		const blob = new Blob([JSON.stringify({ app: "AOSO CUT", keybindings: exportKeybindings() }, null, 2)], {
			type: "application/json",
		});
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = "aoso-cut-shortcuts.json";
		link.click();
		URL.revokeObjectURL(url);
	};

	const importFile = async (file: File) => {
		try {
			const map = parseKeymapFile(await file.text());
			importKeybindings(Object.fromEntries(map));
			toast.success(`${map.size} shortcuts loaded`);
		} catch (error) {
			toast.error("Couldn't load the shortcuts", { description: error instanceof Error ? error.message : undefined });
		}
	};

	const q = query.trim().toLowerCase();
	const visible = BINDABLE.filter(
		(item) =>
			!q ||
			item.description.toLowerCase().includes(q) ||
			(keysByAction.get(item.action) ?? []).some((key) => key.includes(q)),
	);
	const categories = Array.from(new Set(visible.map((item) => item.category)));

	return (
		<Dialog open={isOpen} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[85vh] max-w-2xl flex-col p-0">
				<DialogHeader>
					<DialogTitle>Keyboard shortcuts</DialogTitle>
				</DialogHeader>

				<DialogBody className="scrollbar-thin grow gap-4 overflow-y-auto" data-shortcuts-dialog>
					<div className="flex flex-col gap-2">
						<span className="text-muted-foreground text-xs">Layout</span>
						<div className="flex flex-wrap gap-1.5">
							{KEYMAP_PRESETS.map((preset) => (
								<button
									key={preset.id}
									type="button"
									title={preset.hint}
									onClick={() => applyPreset(preset.id)}
									className="hover:bg-accent rounded-md border px-2.5 py-1 text-xs"
								>
									{preset.name}
								</button>
							))}
						</div>
					</div>
					<Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search shortcuts…" />

					{conflict && (
						<div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
							<span className="flex-1">
								{`${keyParts(conflict.key).join("+")} is used by “${describe(conflict.existing)}”. Use it for “${describe(conflict.action)}” instead?`}
							</span>
							<Button size="sm" variant="outline" onClick={() => setConflict(null)}>
								Cancel
							</Button>
							<Button
								size="sm"
								onClick={() => {
									removeKeybinding(conflict.key);
									assign(conflict.key, conflict.action, conflict.mode);
									setConflict(null);
								}}
							>
								Replace
							</Button>
						</div>
					)}

					<div className="flex flex-col gap-5">
						{categories.map((category) => (
							<div key={category} className="flex flex-col gap-1">
								<h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{category}</h3>
								{visible
									.filter((item) => item.category === category)
									.map((item) => {
										const keys = keysByAction.get(item.action) ?? [];
										const isRecording = recording?.action === item.action;
										return (
											<div key={item.action} className="flex items-center justify-between gap-3 py-0.5">
												<span className="text-sm">{item.description}</span>
												<div className="flex flex-wrap items-center justify-end gap-1.5">
													{isRecording ? (
														<span className="border-primary text-primary rounded-md border border-dashed px-2 py-1 text-xs">
															Press keys… (Esc to stop)
														</span>
													) : keys.length === 0 ? (
														<Button size="sm" variant="outline" onClick={() => startRecording(item.action, "replace")}>
															Set key
														</Button>
													) : (
														keys.map((key) => (
															<span key={key} className="group/key flex items-center">
																<button
																	type="button"
																	title="Click to change"
																	onClick={() => startRecording(item.action, "replace")}
																	className="bg-muted hover:bg-accent flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 font-mono text-xs"
																	dir="ltr"
																>
																	{keyParts(key).join(" + ")}
																</button>
																<button
																	type="button"
																	aria-label={`Remove ${key}`}
																	onClick={() => removeKeybinding(key)}
																	className="text-muted-foreground hover:text-destructive ms-0.5 hidden px-0.5 text-xs group-hover/key:block"
																>
																	×
																</button>
															</span>
														))
													)}
													{!isRecording && keys.length > 0 && (
														<button
															type="button"
															title="Add another key"
															aria-label="Add another key"
															onClick={() => startRecording(item.action, "add")}
															className={cn("text-muted-foreground hover:text-foreground rounded-md border border-dashed px-1.5 text-xs")}
														>
															+
														</button>
													)}
												</div>
											</div>
										);
									})}
							</div>
						))}
						{visible.length === 0 && (
							<p className="text-muted-foreground py-6 text-center text-sm">{`No shortcut matches “${query}”.`}</p>
						)}
					</div>
				</DialogBody>
				<DialogFooter className="flex-wrap gap-2">
					<input
						ref={fileInput}
						type="file"
						accept="application/json,.json"
						className="hidden"
						onChange={(e) => {
							const file = e.target.files?.[0];
							e.target.value = "";
							if (file) void importFile(file);
						}}
					/>
					<Button variant="outline" onClick={() => fileInput.current?.click()}>
						Load from file
					</Button>
					<Button variant="outline" onClick={exportFile}>
						Save to file
					</Button>
					<Button variant="destructive" onClick={resetToDefaults}>
						Reset to default
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
