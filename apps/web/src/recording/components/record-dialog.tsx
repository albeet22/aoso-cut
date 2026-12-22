// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { RecordIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { getDesktop, type CaptureSource } from "@/desktop/bridge";
import { useEditor } from "@/editor/use-editor";
import { addRecordingToTimeline } from "@/recording/apply";
import { ScreenRecording } from "@/recording/recorder";
import { cn } from "@/utils/ui";
import { loadPrompter, PrompterSetup, PrompterView, type PrompterSettings, savePrompter } from "./teleprompter";

type Stage = "setup" | "countdown" | "recording" | "saving";

function clock(seconds: number): string {
	const s = Math.floor(seconds);
	return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function Toggle({
	id,
	label,
	hint,
	checked,
	disabled,
	onChange,
}: {
	id: string;
	label: string;
	hint?: string;
	checked: boolean;
	disabled?: boolean;
	onChange: (value: boolean) => void;
}) {
	return (
		<label htmlFor={id} className={cn("flex items-center justify-between gap-3 py-1", disabled && "opacity-50")}>
			<span className="flex flex-col">
				<span className="text-sm">{label}</span>
				{hint && <span className="text-muted-foreground text-xs">{hint}</span>}
			</span>
			<Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
		</label>
	);
}

/** Media-panel button: record the screen, camera and voice straight into the project. */
export function RecordButton({ disabled }: { disabled?: boolean }) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button
				aria-label="Record"
				variant="outline"
				size="sm"
				disabled={disabled}
				onClick={() => setOpen(true)}
				className="items-center justify-center gap-1.5"
			>
				<HugeiconsIcon icon={RecordIcon} />
				<span className="@max-[16rem]/head:hidden">Record</span>
			</Button>
			{open && <RecordDialog onClose={() => setOpen(false)} />}
		</>
	);
}

function RecordDialog({ onClose }: { onClose: () => void }) {
	const editor = useEditor();
	const desktop = getDesktop();
	const canPick = !!desktop?.capture;
	const [sources, setSources] = useState<CaptureSource[] | null>(canPick ? null : []);
	const [sourceId, setSourceId] = useState<string | null>(null);
	const [microphone, setMicrophone] = useState(true);
	const [camera, setCamera] = useState(false);
	const [systemAudio, setSystemAudio] = useState(false);
	const [autoZoom, setAutoZoom] = useState(true);
	const [stage, setStage] = useState<Stage>("setup");
	const [prompter, setPrompterState] = useState<PrompterSettings>(() => loadPrompter());
	const setPrompter = (value: PrompterSettings) => {
		setPrompterState(value);
		savePrompter(value);
	};
	const showPrompter = prompter.enabled && prompter.script.trim().length > 0;
	const [count, setCount] = useState(3);
	const [elapsed, setElapsed] = useState(0);
	const recording = useRef<ScreenRecording | null>(null);
	const cameraPreview = useRef<HTMLVideoElement>(null);
	const discard = useRef(false);

	const source = sources?.find((s) => s.id === sourceId) ?? null;
	const followsPointer = canPick && source?.kind === "screen";

	useEffect(() => {
		if (!canPick) return;
		void desktop?.capture?.sources().then((result) => {
			if (!result.ok) {
				toast.error("Couldn't list screens", { description: result.error });
				setSources([]);
				return;
			}
			setSources(result.sources);
			setSourceId(result.sources.find((s) => s.kind === "screen")?.id ?? result.sources[0]?.id ?? null);
		});
	}, [canPick, desktop]);

	useEffect(() => {
		if (stage !== "recording") return;
		const timer = setInterval(() => setElapsed(recording.current?.elapsed ?? 0), 250);
		return () => clearInterval(timer);
	}, [stage]);

	useEffect(() => {
		if (stage === "recording" && cameraPreview.current && recording.current?.cameraStream) {
			cameraPreview.current.srcObject = recording.current.cameraStream;
			void cameraPreview.current.play().catch(() => undefined);
		}
	}, [stage]);

	// Leaving mid-recording throws the recording away.
	useEffect(
		() => () => {
			if (recording.current) {
				discard.current = true;
				void recording.current.cancel();
			}
		},
		[],
	);

	const finish = async () => {
		const active = recording.current;
		if (!active) return;
		setStage("saving");
		try {
			const result = await active.stop();
			recording.current = null;
			if (discard.current) return;
			const { zooms } = await addRecordingToTimeline(editor, result, { autoZoom: autoZoom && followsPointer });
			toast.success(`Recording added (${clock(result.seconds)})`, {
				description: zooms > 0 ? `${zooms} automatic zooms follow your pointer. Adjust them on the clip's keyframes.` : undefined,
			});
			onClose();
		} catch (error) {
			toast.error("Couldn't save the recording", { description: error instanceof Error ? error.message : undefined });
			setStage("setup");
		}
	};

	const start = async () => {
		setStage("countdown");
		for (let n = 3; n > 0; n--) {
			setCount(n);
			await new Promise((r) => setTimeout(r, 1000));
		}
		try {
			editor.playback.pause();
			const active = await ScreenRecording.start({
				source: source ? { id: source.id, kind: source.kind, displayId: source.displayId } : null,
				camera,
				microphone,
				systemAudio,
			});
			active.onEnded = () => void finish();
			recording.current = active;
			setElapsed(0);
			setStage("recording");
		} catch (error) {
			const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "AbortError");
			toast.error(denied ? "Recording was not allowed" : "Couldn't start recording", {
				description: denied ? "Allow screen, camera and microphone access, then try again." : error instanceof Error ? error.message : undefined,
			});
			setStage("setup");
		}
	};

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && stage !== "recording" && stage !== "saving") onClose();
			}}
		>
			<DialogContent className={showPrompter && stage !== "setup" ? "max-w-3xl" : "max-w-xl"} data-record-dialog>
				<DialogHeader>
					<DialogTitle>Record screen</DialogTitle>
				</DialogHeader>
				<DialogBody className="gap-4">
					{stage === "setup" && (
						<>
							{canPick ? (
								<div className="flex flex-col gap-2">
									<span className="text-muted-foreground text-xs">What to record</span>
									{sources === null ? (
										<p className="text-muted-foreground text-sm">Looking for screens…</p>
									) : (
										<div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto">
											{sources.map((s) => (
												<button
													key={s.id}
													type="button"
													onClick={() => setSourceId(s.id)}
													className={cn(
														"flex flex-col gap-1 overflow-hidden rounded-md border-2 p-1 text-start",
														sourceId === s.id ? "border-primary" : "border-transparent hover:border-border",
													)}
												>
													{s.thumbnail ? (
														<img src={s.thumbnail} alt={s.name} className="aspect-video w-full rounded object-cover" />
													) : (
														<div className="bg-muted aspect-video w-full rounded" />
													)}
													<span className="truncate text-xs">{s.kind === "screen" ? `Screen, ${s.name}` : s.name}</span>
												</button>
											))}
										</div>
									)}
								</div>
							) : (
								<p className="text-muted-foreground text-sm">
									Your browser will ask which screen, window or tab to record.
								</p>
							)}
							<div className="flex flex-col">
								<Toggle id="rec-mic" label="Microphone" checked={microphone} onChange={setMicrophone} />
								<Toggle id="rec-cam" label="Camera" hint="Added as a separate clip in a corner" checked={camera} onChange={setCamera} />
								<Toggle id="rec-sys" label="Computer sound" checked={systemAudio} onChange={setSystemAudio} />
								<Toggle
									id="rec-zoom"
									label="Auto zoom"
									hint={canPick ? "Zooms in where your pointer stops (whole-screen recordings)" : "Needs the Windows app"}
									checked={autoZoom && followsPointer}
									disabled={!followsPointer}
									onChange={setAutoZoom}
								/>
							</div>
							<PrompterSetup value={prompter} onChange={setPrompter} />
						</>
					)}
					{stage === "countdown" && (
						<div className="flex flex-col items-center gap-2 py-8">
							<span className="text-6xl font-bold tabular-nums">{count}</span>
							<span className="text-muted-foreground text-sm">Recording starts…</span>
						</div>
					)}
					{showPrompter && (stage === "countdown" || stage === "recording") && (
						<PrompterView
							value={prompter}
							running={stage === "recording"}
							onSpeed={(speed) => setPrompter({ ...prompter, speed })}
						/>
					)}
					{stage === "recording" && (
						<div className="flex flex-col items-center gap-3 py-4">
							<div className="flex items-center gap-2 text-2xl font-semibold tabular-nums" dir="ltr">
								<span className="size-3 animate-pulse rounded-full bg-red-500" />
								{clock(elapsed)}
							</div>
							{camera && <video ref={cameraPreview} muted playsInline className="h-28 rounded-lg border" />}
							<span className="text-muted-foreground text-center text-xs">
								Work in any window; come back here and press Stop when you're done.
							</span>
						</div>
					)}
					{stage === "saving" && (
						<p className="text-muted-foreground py-8 text-center text-sm">Adding the recording to the timeline…</p>
					)}
				</DialogBody>
				<DialogFooter>
					{stage === "setup" && (
						<>
							<Button variant="outline" onClick={onClose}>
								Cancel
							</Button>
							<Button disabled={canPick && !source} onClick={() => void start()}>
								<HugeiconsIcon icon={RecordIcon} />
								Start recording
							</Button>
						</>
					)}
					{stage === "recording" && (
						<>
							<Button
								variant="outline"
								onClick={() => {
									discard.current = true;
									void recording.current?.cancel().then(() => {
										recording.current = null;
										onClose();
									});
								}}
							>
								Discard
							</Button>
							<Button variant="destructive" onClick={() => void finish()}>
								Stop
							</Button>
						</>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
