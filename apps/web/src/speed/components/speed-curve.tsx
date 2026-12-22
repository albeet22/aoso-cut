// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useRef, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import type { AudioElement, RetimeConfig, VideoElement } from "@/timeline";
import {
	MAX_CURVE_SPEED,
	MIN_CURVE_SPEED,
	SPEED_CURVE_PRESETS,
	type SpeedCurvePoint,
	buildCurveFromPreset,
	normalizePoints,
} from "@/retime/curve";
import { getSourceSpanAtClipTime } from "@/retime";
import { cn } from "@/utils/ui";

const WIDTH = 260;
const HEIGHT = 96;
const PAD = 8;
const LOG_MIN = Math.log(MIN_CURVE_SPEED);
const LOG_MAX = Math.log(MAX_CURVE_SPEED);

const toX = (x: number) => PAD + x * (WIDTH - PAD * 2);
const toY = (speed: number) =>
	PAD + (1 - (Math.log(speed) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * (HEIGHT - PAD * 2);
const fromY = (y: number) => {
	const t = 1 - (y - PAD) / (HEIGHT - PAD * 2);
	const speed = Math.exp(LOG_MIN + Math.min(1, Math.max(0, t)) * (LOG_MAX - LOG_MIN));
	return Math.round(speed * 10) / 10;
};

/** CapCut-style speed ramps: pick a preset, then drag points up (faster) or down (slower). */
export function SpeedCurveSection({
	element,
	trackId,
}: {
	element: AudioElement | VideoElement;
	trackId: string;
}) {
	const editor = useEditor();
	const curve = element.retime?.curve;
	const svgRef = useRef<SVGSVGElement>(null);
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const [draft, setDraft] = useState<SpeedCurvePoint[] | null>(null);
	const points = draft ?? (curve ? normalizePoints(curve.points) : null);

	const visibleSpan = () =>
		Math.max(1, getSourceSpanAtClipTime({ clipTime: element.duration, retime: element.retime }));

	const commit = (retime: RetimeConfig | undefined) =>
		editor.timeline.updateElementRetime({ trackId, elementId: element.id, retime });

	const pickPreset = (presetId: string | null) => {
		if (presetId === null) {
			if (curve) commit(undefined);
			return;
		}
		const next = buildCurveFromPreset({ presetId, spanTicks: visibleSpan() });
		if (next) commit({ rate: 1, maintainPitch: false, curve: next });
	};

	const pointerSpeed = (event: React.PointerEvent) => {
		const rect = svgRef.current?.getBoundingClientRect();
		if (!rect) return null;
		const y = ((event.clientY - rect.top) / rect.height) * HEIGHT;
		return fromY(y);
	};

	const onPointerMove = (event: React.PointerEvent) => {
		if (dragIndex === null || !points) return;
		const speed = pointerSpeed(event);
		if (speed === null) return;
		setDraft(points.map((point, i) => (i === dragIndex ? { ...point, y: speed } : point)));
	};

	const onPointerUp = () => {
		if (dragIndex !== null && draft && curve) {
			commit({
				rate: 1,
				maintainPitch: false,
				curve: { ...curve, preset: undefined, points: draft },
			});
		}
		setDragIndex(null);
		setDraft(null);
	};

	return (
		<div className="flex flex-col gap-2">
			<span className="text-muted-foreground text-xs">Speed curve</span>
			<div className="grid grid-cols-3 gap-1.5">
				<CurveChip label="None" active={!curve} onClick={() => pickPreset(null)} />
				{SPEED_CURVE_PRESETS.map((preset) => (
					<CurveChip
						key={preset.id}
						label={preset.name}
						active={curve?.preset === preset.id}
						onClick={() => pickPreset(preset.id)}
					/>
				))}
			</div>
			{points && (
				<div className="flex flex-col gap-1">
					<svg
						ref={svgRef}
						viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
						className="bg-muted/40 w-full touch-none rounded-md border"
						onPointerMove={onPointerMove}
						onPointerUp={onPointerUp}
						onPointerLeave={onPointerUp}
						role="img"
						aria-label="Speed curve"
					>
						<line x1={PAD} x2={WIDTH - PAD} y1={toY(1)} y2={toY(1)} className="stroke-muted-foreground/40" strokeDasharray="3 3" />
						<text x={WIDTH - PAD} y={toY(1) - 3} textAnchor="end" className="fill-muted-foreground text-[8px]">1x</text>
						<polyline
							fill="none"
							className="stroke-primary"
							strokeWidth={2}
							points={points.map((point) => `${toX(point.x)},${toY(point.y)}`).join(" ")}
						/>
						{points.map((point, index) => (
							<circle
								key={`${point.x}-${index}`}
								cx={toX(point.x)}
								cy={toY(point.y)}
								r={dragIndex === index ? 6 : 4.5}
								className={cn("fill-background stroke-primary cursor-ns-resize")}
								strokeWidth={2}
								onPointerDown={(event) => {
									(event.target as Element).setPointerCapture?.(event.pointerId);
									setDragIndex(index);
								}}
							>
								<title>{`${point.y}x`}</title>
							</circle>
						))}
					</svg>
					<p className="text-muted-foreground text-xs">
						{dragIndex !== null && points[dragIndex]
							? `${points[dragIndex].y}x`
							: "Drag a point up to speed up, down to slow down."}
					</p>
				</div>
			)}
		</div>
	);
}

function CurveChip({
	label,
	active,
	onClick,
}: {
	label: string;
	active: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className={cn(
				"rounded-md border px-1 py-1 text-xs transition-colors",
				active ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
			)}
		>
			{label}
		</button>
	);
}
