// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { type ReactNode, useRef } from "react";
import { Label } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import { Slider } from "@/components/ui/slider";
import type { NumberParamDefinition } from "@/params";
import { numberView, sliderView } from "@/params/number-view";
import { usePropertyDraft } from "../hooks/use-property-draft";

type NumberEdit = {
	param: NumberParamDefinition;
	value: number;
	/** While dragging or typing. */
	onPreview: (value: number) => void;
	/** Let go: one step of the history. */
	onCommit: () => void;
};

/** One number of a clip: its name, a box to type in, and a slider under them when it has two ends. */
export function NumberRow({
	param,
	label = param.label,
	value,
	onPreview,
	onCommit,
	before,
	after,
	ends,
}: NumberEdit & {
	label?: string;
	/** The keyframe button, in front of the name. */
	before?: ReactNode;
	/** Something that belongs beside the box, such as the chain between width and height. */
	after?: ReactNode;
	/** Other ends for the slider, such as a fade no longer than its clip. */
	ends?: readonly [number, number];
}) {
	const slider = sliderView(param, ends);
	// A dragged cap is pulled onto the usual value nearby; the arrow keys are not.
	const dragging = useRef(false);

	return (
		<div className="flex flex-col gap-2" data-setting={param.key}>
			<div className="flex min-h-7 items-center gap-1.5">
				{before}
				<Label className="me-auto min-w-0 truncate leading-5">{label}</Label>
				{after}
				<NumberBox
					param={param}
					label={label}
					// With a slider under it the box needs no handle to drag.
					icon={slider ? null : param.shortLabel}
					value={value}
					onPreview={onPreview}
					onCommit={onCommit}
					className="w-21 shrink-0"
				/>
			</div>
			{slider && (
				<Slider
					className="h-4"
					value={[slider.position(value)]}
					min={slider.min}
					max={slider.max}
					step={slider.step}
					origin={slider.origin}
					aria-label={label}
					valueText={numberView(param).text(value)}
					onPointerDown={() => {
						dragging.current = true;
					}}
					onKeyDown={() => {
						dragging.current = false;
					}}
					onValueChange={([position]) => onPreview(slider.value(position, dragging.current))}
					onValueCommit={onCommit}
				/>
			)}
		</div>
	);
}

/** The box alone: type, drag its handle, or put the usual value back. */
export function NumberBox({
	param,
	label = param.label,
	value,
	onPreview,
	onCommit,
	icon = param.shortLabel,
	className,
}: NumberEdit & { label?: string; icon?: ReactNode; className?: string }) {
	const view = numberView(param);
	const draft = usePropertyDraft({
		displayValue: view.text(value),
		parse: view.read,
		onPreview,
		onCommit,
	});
	return (
		<NumberField
			icon={icon}
			aria-label={label}
			className={className}
			value={draft.displayValue}
			dragSensitivity="slow"
			isDefault={Math.abs(value - param.default) < 1e-6}
			onFocus={draft.onFocus}
			onChange={draft.onChange}
			onBlur={draft.onBlur}
			onScrub={(shown) => onPreview(view.keep(shown))}
			onScrubEnd={onCommit}
			onReset={() => {
				onPreview(param.default);
				onCommit();
			}}
		/>
	);
}

/** A setting that needs no more than one line: its name, and a switch, colour or list at the other end. */
export function SettingRow({
	label,
	before,
	children,
	name,
}: {
	label: string;
	before?: ReactNode;
	children: ReactNode;
	name?: string;
}) {
	return (
		<div className="flex min-h-7 items-center gap-1.5" data-setting={name}>
			{before}
			<Label className="me-auto min-w-0 leading-5">{label}</Label>
			{children}
		</div>
	);
}
