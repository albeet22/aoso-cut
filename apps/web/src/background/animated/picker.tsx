// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useRef, useState } from "react";
import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";
import { ANIMATED_BACKGROUNDS, type AnimatedBackground } from "./presets";

/** Live thumbnails of the moving backgrounds; a click uses one. */
export function AnimatedBackgroundPicker() {
	const editor = useEditor();
	const background = useEditor((e) => e.project.getActive().settings.background);
	const current = background.type === "animated" ? background.preset : null;
	return (
		<div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
			{ANIMATED_BACKGROUNDS.map((preset) => (
				<Thumb
					key={preset.id}
					preset={preset}
					selected={current === preset.id}
					onSelect={() =>
						void editor.project.updateSettings({
							settings: { background: { type: "animated", preset: preset.id } },
						})
					}
				/>
			))}
		</div>
	);
}

function Thumb({ preset, selected, onSelect }: { preset: AnimatedBackground; selected: boolean; onSelect: () => void }) {
	const ref = useRef<HTMLCanvasElement>(null);
	const near = useNearViewport(ref);
	const [hovered, setHovered] = useState(false);
	// A still frame for every thumbnail; it moves while hovered or chosen.
	const moving = hovered || selected;
	useQueuedPreview({
		canvasRef: ref,
		key: `bg:${preset.id}`,
		enabled: near && !moving,
		draw: (canvas) => {
			const ctx = canvas.getContext("2d");
			if (ctx) preset.draw(ctx, canvas.width, canvas.height, 3);
		},
	});
	useEffect(() => {
		const canvas = ref.current;
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx || !near || !moving) return;
		let frame = 0;
		const start = performance.now();
		const tick = () => {
			preset.draw(ctx, canvas.width, canvas.height, 3 + (performance.now() - start) / 1000);
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [preset, near, moving]);
	return (
		<button
			type="button"
			title={preset.name}
			aria-label={preset.name}
			aria-pressed={selected}
			onClick={onSelect}
			onMouseEnter={() => setHovered(true)}
			onMouseLeave={() => setHovered(false)}
			className={cn(
				"flex min-w-0 flex-col items-center gap-1 rounded-md border-2 p-0.5",
				selected ? "border-primary" : "border-transparent",
			)}
		>
			<canvas ref={ref} width={192} height={108} className="aspect-video w-full rounded-sm" />
			<span className="max-w-full truncate text-[10px] leading-4">{preset.name}</span>
		</button>
	);
}
