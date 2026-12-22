// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { ColorMatchSection } from "@/color-match/components/match-section";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import type { ImageElement, VideoElement } from "@/timeline";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/section";
import { cn } from "@/utils/ui";
import { buildCurve, normalizePoints } from "@/grade/curves";
import { CubeError, importCubeFile } from "@/grade/cube";
import {
	type ClipGrade,
	type CurveChannel,
	type CurvePoint,
	type HslBand,
	type HslBandId,
	HSL_BANDS,
	IDENTITY_CURVE,
	isGradeActive,
	NEUTRAL_BAND,
	NEUTRAL_WHEEL,
	type WheelRange,
	type WheelValue,
	WHEEL_RANGES,
} from "@/grade/types";

type Element = VideoElement | ImageElement;

/** Colour wheels, curves, per-colour HSL and LUT import for one clip. */
export function ColorGradeTab({ element, trackId }: { element: Element; trackId: string }) {
	const editor = useEditor();
	const grade: ClipGrade = element.grade ?? {};

	/** Dragging previews; the release is one undo step. */
	const save = (next: ClipGrade, commit = true) => {
		const update = { grade: isGradeActive(next) || next.lut ? next : undefined };
		const preview = () =>
			editor.timeline.previewElements({
				updates: [{ trackId, elementId: element.id, updates: update }],
			});
		if (!commit) {
			preview();
			return;
		}
		if (editor.timeline.isPreviewActive()) {
			preview();
			editor.timeline.commitPreview();
			return;
		}
		editor.timeline.updateElements({ updates: [{ trackId, elementId: element.id, patch: update }] });
	};

	return (
		<>
			<ColorMatchSection element={element} grade={grade} save={(next) => save(next)} />
			<Section collapsible sectionKey={`${element.id}:grade-wheels`}>
				<SectionHeader>
					<SectionTitle>Color wheels</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<div className="grid grid-cols-3 gap-2" dir="ltr">
						{WHEEL_RANGES.map((range) => (
							<ColorWheel
								key={range.id}
								label={range.label}
								value={grade.wheels?.[range.id] ?? NEUTRAL_WHEEL}
								onChange={(value, commit) =>
									save({ ...grade, wheels: { ...grade.wheels, [range.id as WheelRange]: value } }, commit)
								}
							/>
						))}
					</div>
				</SectionContent>
			</Section>

			<CurvesSection grade={grade} elementId={element.id} save={save} />
			<HslSection grade={grade} elementId={element.id} save={save} />
			<LutSection grade={grade} elementId={element.id} save={save} />

			{isGradeActive(grade) && (
				<div className="px-4 pb-4">
					<Button variant="outline" size="sm" className="w-full" onClick={() => save({})}>
						Reset color grade
					</Button>
				</div>
			)}
		</>
	);
}

type SaveFn = (next: ClipGrade, commit?: boolean) => void;

const WHEEL_SIZE = 84;

function ColorWheel({
	label,
	value,
	onChange,
}: {
	label: string;
	value: WheelValue;
	onChange: (value: WheelValue, commit: boolean) => void;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const dragging = useRef(false);
	const latest = useRef(value);
	latest.current = value;

	const fromEvent = (event: ReactPointerEvent): WheelValue => {
		const box = ref.current?.getBoundingClientRect();
		if (!box) return latest.current;
		let x = ((event.clientX - box.left) / box.width) * 2 - 1;
		let y = -(((event.clientY - box.top) / box.height) * 2 - 1);
		const r = Math.hypot(x, y);
		if (r > 1) {
			x /= r;
			y /= r;
		}
		return { ...latest.current, x: round2(x), y: round2(y) };
	};

	const radius = WHEEL_SIZE / 2;
	return (
		<div className="flex flex-col items-center gap-1.5">
			<div
				ref={ref}
				role="slider"
				aria-label={label}
				aria-valuenow={Math.round(Math.hypot(value.x, value.y) * 100)}
				tabIndex={0}
				className="relative cursor-crosshair touch-none rounded-full"
				style={{
					width: WHEEL_SIZE,
					height: WHEEL_SIZE,
					background:
						"radial-gradient(circle, rgba(128,128,128,1) 0%, rgba(128,128,128,0) 70%), conic-gradient(from 0deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
				}}
				onPointerDown={(event) => {
					dragging.current = true;
					event.currentTarget.setPointerCapture(event.pointerId);
					onChange(fromEvent(event), false);
				}}
				onPointerMove={(event) => {
					if (dragging.current) onChange(fromEvent(event), false);
				}}
				onPointerUp={(event) => {
					if (!dragging.current) return;
					dragging.current = false;
					onChange(fromEvent(event), true);
				}}
				onDoubleClick={() => onChange({ ...value, x: 0, y: 0 }, true)}
				title="Drag to tint, double-click to reset"
			>
				<span
					className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
					style={{ left: radius + value.x * radius, top: radius - value.y * radius }}
				/>
			</div>
			<span className="text-xs">{label}</span>
			<Slider
				className="w-full"
				value={[Math.round(value.luma * 100)]}
				min={-100}
				max={100}
				step={1}
				aria-label={`${label} brightness`}
				onValueChange={([next]) => onChange({ ...value, luma: next / 100 }, false)}
				onValueCommit={([next]) => onChange({ ...value, luma: next / 100 }, true)}
			/>
		</div>
	);
}

const CURVE_CHANNELS: Array<{ id: CurveChannel; label: string; color: string }> = [
	{ id: "master", label: "All", color: "#64748b" },
	{ id: "red", label: "R", color: "#ef4444" },
	{ id: "green", label: "G", color: "#22c55e" },
	{ id: "blue", label: "B", color: "#3b82f6" },
];

const CURVE_SIZE = 220;

function CurvesSection({ grade, elementId, save }: { grade: ClipGrade; elementId: string; save: SaveFn }) {
	const [channel, setChannel] = useState<CurveChannel>("master");
	const svg = useRef<SVGSVGElement>(null);
	const drag = useRef<{ index: number; points: CurvePoint[] } | null>(null);
	const points = normalizePoints(grade.curves?.[channel]).length
		? normalizePoints(grade.curves?.[channel])
		: IDENTITY_CURVE;
	const color = CURVE_CHANNELS.find((c) => c.id === channel)?.color ?? "#fff";

	const setPoints = (next: CurvePoint[], commit: boolean) =>
		save({ ...grade, curves: { ...grade.curves, [channel]: next } }, commit);

	const toPoint = (event: { clientX: number; clientY: number }): CurvePoint => {
		const box = svg.current?.getBoundingClientRect();
		if (!box) return { x: 0, y: 0 };
		return {
			x: clamp((event.clientX - box.left) / box.width),
			y: clamp(1 - (event.clientY - box.top) / box.height),
		};
	};

	const f = buildCurve(points);
	let path = "";
	for (let i = 0; i <= 64; i++) {
		const x = i / 64;
		path += `${i === 0 ? "M" : "L"}${(x * CURVE_SIZE).toFixed(1)},${((1 - f(x)) * CURVE_SIZE).toFixed(1)}`;
	}

	return (
		<Section collapsible sectionKey={`${elementId}:grade-curves`}>
			<SectionHeader>
				<SectionTitle>Curves</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-2" dir="ltr">
					<div className="flex gap-1">
						{CURVE_CHANNELS.map((c) => (
							<button
								key={c.id}
								type="button"
								onClick={() => setChannel(c.id)}
								className={cn(
									"rounded-md border px-2.5 py-1 text-xs",
									channel === c.id ? "border-transparent bg-foreground text-background font-medium" : "border-transparent bg-accent hover:bg-muted",
								)}
								style={{ color: c.id === "master" ? undefined : c.color }}
							>
								{c.label}
							</button>
						))}
						<Button
							variant="ghost"
							size="sm"
							className="ml-auto h-7 text-xs"
							onClick={() => setPoints(IDENTITY_CURVE, true)}
						>
							Reset curve
						</Button>
					</div>
					<svg
						ref={svg}
						viewBox={`0 0 ${CURVE_SIZE} ${CURVE_SIZE}`}
						className="bg-muted/40 w-full touch-none rounded-md border"
						role="img"
						aria-label="Curve editor"
						onPointerDown={(event) => {
							const p = toPoint(event);
							let index = points.findIndex(
								(q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.06,
							);
							let next = points;
							if (index < 0) {
								next = normalizePoints([...points, p]);
								index = next.findIndex((q) => Math.abs(q.x - p.x) < 1e-6);
							}
							drag.current = { index, points: next };
							event.currentTarget.setPointerCapture(event.pointerId);
							setPoints(next, false);
						}}
						onPointerMove={(event) => {
							const d = drag.current;
							if (!d || d.index < 0) return;
							const p = toPoint(event);
							const next = d.points.map((q) => ({ ...q }));
							const isEnd = d.index === 0 || d.index === next.length - 1;
							const lo = d.index > 0 ? next[d.index - 1].x + 0.02 : 0;
							const hi = d.index < next.length - 1 ? next[d.index + 1].x - 0.02 : 1;
							next[d.index] = { x: isEnd ? next[d.index].x : Math.min(hi, Math.max(lo, p.x)), y: p.y };
							d.points = next;
							setPoints(next, false);
						}}
						onPointerUp={() => {
							const d = drag.current;
							drag.current = null;
							if (d) setPoints(d.points, true);
						}}
						onDoubleClick={(event) => {
							const p = toPoint(event);
							const index = points.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.06);
							if (index > 0 && index < points.length - 1) {
								setPoints(points.filter((_, i) => i !== index), true);
							}
						}}
					>
						{[0.25, 0.5, 0.75].map((t) => (
							<g key={t} className="stroke-muted-foreground/25">
								<line x1={t * CURVE_SIZE} x2={t * CURVE_SIZE} y1={0} y2={CURVE_SIZE} />
								<line y1={t * CURVE_SIZE} y2={t * CURVE_SIZE} x1={0} x2={CURVE_SIZE} />
							</g>
						))}
						<line x1={0} y1={CURVE_SIZE} x2={CURVE_SIZE} y2={0} className="stroke-muted-foreground/30" strokeDasharray="3 3" />
						<path d={path} fill="none" stroke={color} strokeWidth={2} />
						{points.map((p, i) => (
							<circle
								key={`${i}-${p.x}`}
								cx={p.x * CURVE_SIZE}
								cy={(1 - p.y) * CURVE_SIZE}
								r={5}
								fill={color}
								stroke="#111"
								strokeWidth={1}
							/>
						))}
					</svg>
					<span className="text-muted-foreground text-xs">
						Click to add a point, drag to move, double-click to remove
					</span>
				</div>
			</SectionContent>
		</Section>
	);
}

function HslSection({ grade, elementId, save }: { grade: ClipGrade; elementId: string; save: SaveFn }) {
	const [band, setBand] = useState<HslBandId>("red");
	const value: HslBand = grade.hsl?.[band] ?? NEUTRAL_BAND;
	const set = (changes: Partial<HslBand>, commit: boolean) =>
		save({ ...grade, hsl: { ...grade.hsl, [band]: { ...value, ...changes } } }, commit);

	return (
		<Section collapsible sectionKey={`${elementId}:grade-hsl`}>
			<SectionHeader>
				<SectionTitle>HSL</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					<div className="flex flex-wrap gap-1.5">
						{HSL_BANDS.map((b) => {
							const changed = grade.hsl?.[b.id];
							const active =
								changed && (changed.hue !== 0 || changed.saturation !== 0 || changed.lightness !== 0);
							return (
								<button
									key={b.id}
									type="button"
									title={b.label}
									aria-label={b.label}
									aria-pressed={band === b.id}
									onClick={() => setBand(b.id)}
									className={cn(
										"relative size-7 rounded-full border-2",
										band === b.id ? "border-primary" : "border-transparent",
									)}
									style={{ backgroundColor: b.swatch }}
								>
									{active && (
										<span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-white" />
									)}
								</button>
							);
						})}
					</div>
					<BandSlider label="Hue" value={value.hue} onChange={(v, c) => set({ hue: v }, c)} />
					<BandSlider label="Saturation" value={value.saturation} onChange={(v, c) => set({ saturation: v }, c)} />
					<BandSlider label="Lightness" value={value.lightness} onChange={(v, c) => set({ lightness: v }, c)} />
				</div>
			</SectionContent>
		</Section>
	);
}

function BandSlider({
	label,
	value,
	onChange,
}: {
	label: string;
	value: number;
	onChange: (value: number, commit: boolean) => void;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span>{value}</span>
			</div>
			<Slider
				value={[value]}
				min={-100}
				max={100}
				step={1}
				aria-label={label}
				onValueChange={([next]) => onChange(next, false)}
				onValueCommit={([next]) => onChange(next, true)}
			/>
		</div>
	);
}

function LutSection({ grade, elementId, save }: { grade: ClipGrade; elementId: string; save: SaveFn }) {
	const input = useRef<HTMLInputElement>(null);
	const amount = grade.lutAmount ?? 1;

	const onFile = async (file: File | undefined) => {
		if (!file) return;
		try {
			const lut = await importCubeFile(file);
			save({ ...grade, lut, lutAmount: 1 });
			toast.success(`LUT ${lut.name} applied`);
		} catch (error) {
			toast.error("Couldn't read the LUT", {
				description: error instanceof CubeError ? error.message : "Choose a 3D .cube file",
			});
		}
	};

	return (
		<Section collapsible sectionKey={`${elementId}:grade-lut`}>
			<SectionHeader>
				<SectionTitle>LUT</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<div className="flex flex-col gap-3">
					<input
						ref={input}
						type="file"
						accept=".cube"
						className="hidden"
						onChange={(event) => {
							void onFile(event.target.files?.[0]);
							event.target.value = "";
						}}
					/>
					{grade.lut ? (
						<>
							<div className="flex items-center justify-between gap-2">
								<span className="truncate text-sm" data-no-translate>
									{grade.lut.name}
								</span>
								<Button
									variant="outline"
									size="sm"
									onClick={() => save({ ...grade, lut: undefined, lutAmount: undefined })}
								>
									Remove LUT
								</Button>
							</div>
							<div className="flex flex-col gap-1.5">
								<div className="flex items-center justify-between text-xs">
									<span className="text-muted-foreground">LUT strength</span>
									<span>{Math.round(amount * 100)}</span>
								</div>
								<Slider
									value={[Math.round(amount * 100)]}
									min={0}
									max={100}
									step={1}
									aria-label="LUT strength"
									onValueChange={([next]) => save({ ...grade, lutAmount: next / 100 }, false)}
									onValueCommit={([next]) => save({ ...grade, lutAmount: next / 100 }, true)}
								/>
							</div>
						</>
					) : (
						<p className="text-muted-foreground text-xs">
							Import a .cube LUT from Resolve, Premiere or a LUT pack.
						</p>
					)}
					<Button variant="outline" size="sm" onClick={() => input.current?.click()}>
						{grade.lut ? "Replace LUT" : "Import .cube LUT"}
					</Button>
				</div>
			</SectionContent>
		</Section>
	);
}

function clamp(v: number): number {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}

function round2(v: number): number {
	return Math.round(v * 100) / 100;
}
