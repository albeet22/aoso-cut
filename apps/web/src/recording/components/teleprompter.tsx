// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/utils/ui";

export interface PrompterSettings {
	enabled: boolean;
	script: string;
	/** Scroll speed, pixels per second. */
	speed: number;
	fontSize: number;
	/** Flip left-right, for a mirror (beam-splitter) prompter. */
	mirror: boolean;
}

const KEY = "aoso-cut:teleprompter";
export const DEFAULT_PROMPTER: PrompterSettings = { enabled: false, script: "", speed: 40, fontSize: 32, mirror: false };

export function loadPrompter(): PrompterSettings {
	try {
		const raw = localStorage.getItem(KEY);
		if (raw) return { ...DEFAULT_PROMPTER, ...JSON.parse(raw) };
	} catch {}
	return DEFAULT_PROMPTER;
}

export function savePrompter(value: PrompterSettings): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(value));
	} catch {}
}

/** Seconds it takes to read a script at about 150 words a minute. */
export function readingSeconds(script: string): number {
	const words = script.trim().split(/\s+/).filter(Boolean).length;
	return Math.round((words / 150) * 60);
}

function Row({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span dir="ltr">{value}</span>
			</div>
			{children}
		</div>
	);
}

/** Setup: the script and how it scrolls. */
export function PrompterSetup({
	value,
	onChange,
}: {
	value: PrompterSettings;
	onChange: (value: PrompterSettings) => void;
}) {
	const set = (patch: Partial<PrompterSettings>) => onChange({ ...value, ...patch });
	const seconds = readingSeconds(value.script);
	return (
		<div className="flex flex-col gap-2 rounded-md border p-2">
			<label htmlFor="rec-prompter" className="flex items-center justify-between gap-3">
				<span className="flex flex-col">
					<span className="text-sm">Teleprompter</span>
					<span className="text-muted-foreground text-xs">Your script scrolls while you record</span>
				</span>
				<Switch id="rec-prompter" checked={value.enabled} onCheckedChange={(enabled) => set({ enabled })} />
			</label>
			{value.enabled && (
				<>
					<Textarea
						value={value.script}
						onChange={(event) => set({ script: event.target.value })}
						placeholder="Paste or type what you want to say…"
						className="min-h-28 text-sm"
						dir={value.script ? "auto" : undefined}
					/>
					{seconds > 0 && (
						<span className="text-muted-foreground text-xs">{`About ${seconds}s to read`}</span>
					)}
					<div className="grid grid-cols-2 gap-3">
						<Row label="Speed" value={`${value.speed}`}>
							<Slider
								value={[value.speed]}
								min={10}
								max={150}
								step={5}
								aria-label="Speed"
								onValueChange={([speed]) => set({ speed })}
							/>
						</Row>
						<Row label="Text size" value={`${value.fontSize}`}>
							<Slider
								value={[value.fontSize]}
								min={18}
								max={64}
								step={2}
								aria-label="Text size"
								onValueChange={([fontSize]) => set({ fontSize })}
							/>
						</Row>
					</div>
					<label htmlFor="rec-mirror" className="flex items-center justify-between gap-3 text-sm">
						Mirror the text
						<Switch id="rec-mirror" checked={value.mirror} onCheckedChange={(mirror) => set({ mirror })} />
					</label>
				</>
			)}
		</div>
	);
}

/** The scrolling script. Space pauses, arrows change speed. */
export function PrompterView({
	value,
	running,
	onSpeed,
}: {
	value: PrompterSettings;
	running: boolean;
	onSpeed: (speed: number) => void;
}) {
	const box = useRef<HTMLDivElement>(null);
	const [paused, setPaused] = useState(false);
	const speed = useRef(value.speed);
	speed.current = value.speed;
	const position = useRef(0);

	useEffect(() => {
		if (!running || paused) return;
		let frame = 0;
		let last = performance.now();
		const step = (now: number) => {
			const el = box.current;
			if (el) {
				position.current = Math.min(el.scrollHeight, position.current + ((now - last) / 1000) * speed.current);
				el.scrollTop = position.current;
			}
			last = now;
			frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [running, paused]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
			if (event.code === "Space") {
				event.preventDefault();
				setPaused((p) => !p);
			} else if (event.key === "ArrowUp") onSpeed(Math.min(150, speed.current + 5));
			else if (event.key === "ArrowDown") onSpeed(Math.max(10, speed.current - 5));
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onSpeed]);

	return (
		<div className="flex w-full flex-col gap-2" data-teleprompter>
			<div className="relative overflow-hidden rounded-lg bg-black">
				<div
					ref={box}
					className="h-64 overflow-hidden px-6 text-white"
					onScroll={(event) => {
						position.current = event.currentTarget.scrollTop;
					}}
					onWheel={(event) => {
						position.current = Math.max(0, position.current + event.deltaY);
						if (box.current) box.current.scrollTop = position.current;
					}}
				>
					<div className="h-24" />
					<p
						dir="auto"
						className={cn("leading-snug font-semibold whitespace-pre-wrap", value.mirror && "-scale-x-100")}
						style={{ fontSize: value.fontSize }}
					>
						{value.script}
					</p>
					<div className="h-64" />
				</div>
				<div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black to-transparent" />
				<div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black to-transparent" />
				<div className="pointer-events-none absolute inset-x-0 top-24 border-t border-yellow-300/50" />
			</div>
			<div className="flex items-center justify-center gap-2">
				<Button size="sm" variant="outline" onClick={() => onSpeed(Math.max(10, value.speed - 5))}>
					Slower
				</Button>
				<Button size="sm" variant="outline" onClick={() => setPaused((p) => !p)}>
					{paused ? "Resume" : "Pause"}
				</Button>
				<Button size="sm" variant="outline" onClick={() => onSpeed(Math.min(150, value.speed + 5))}>
					Faster
				</Button>
				<Button
					size="sm"
					variant="text"
					onClick={() => {
						position.current = 0;
						if (box.current) box.current.scrollTop = 0;
					}}
				>
					From the top
				</Button>
			</div>
		</div>
	);
}
