// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { formatNumberForDisplay, getFractionDigitsForStep, snapToStep } from "@/utils/math";
import type { NumberParamDefinition } from "@/params";

/** A number as the settings show it: 1 kept as a size is "100%" in the box. */
export interface NumberView {
	/** What the box says, with its unit. */
	text: (kept: number) => string;
	/** What was typed ("50", "50%", "1.5 s"), as it is kept; null when it is no number. */
	read: (typed: string) => number | null;
	/** The nearest allowed number to a shown one, as it is kept. */
	keep: (shown: number) => number;
}

export function numberView(param: NumberParamDefinition): NumberView {
	const { times, min, max, step } = shownRange(param);
	const isPercent = param.unit === "percent" || param.displayMultiplier === 100;
	const unit = param.look?.unit ?? (isPercent ? "%" : "");
	const digits = getFractionDigitsForStep({ step });
	const keep = (shown: number) => {
		const snapped = snapToStep({ value: shown, step });
		return Math.max(min, max === undefined ? snapped : Math.min(max, snapped)) / times;
	};
	return {
		text: (kept) => `${formatNumberForDisplay({ value: kept * times, maxFractionDigits: digits })}${unit}`,
		read: (typed) => {
			const shown = Number.parseFloat(typed);
			return Number.isNaN(shown) ? null : keep(shown);
		},
		keep,
	};
}

/** The limits of the box, in shown units. */
function shownRange(param: NumberParamDefinition): { times: number; min: number; max?: number; step: number } {
	// "percent" shows a share of the largest value; displayMultiplier gives its limits already multiplied.
	if (param.unit === "percent") return { times: 100 / (param.max ?? 100), min: 0, max: 100, step: 1 };
	if (param.displayMultiplier !== undefined) {
		return { times: param.displayMultiplier, min: param.min, max: param.max, step: param.step };
	}
	const times = param.look?.times ?? 1;
	const round = (value: number) => Number((value * times).toFixed(6));
	return {
		times,
		min: round(param.min),
		max: param.max === undefined ? undefined : round(param.max),
		step: round(param.step),
	};
}

/** The slider of a number: its own scale, and the way there and back. */
export interface SliderView {
	min: number;
	max: number;
	step: number;
	/** Where it is marked: the middle of "less or more". */
	origin?: number;
	position: (kept: number) => number;
	/** `snap` pulls a dragged cap onto the usual value when it comes close. */
	value: (position: number, snap: boolean) => number;
}

const STEPS_ACROSS = 400;
const SNAP_SHARE = 0.012;

/** Null for a number without two ends, such as a position. */
export function sliderView(
	param: NumberParamDefinition,
	ends: readonly [number, number] | undefined = param.look?.slider,
): SliderView | null {
	const { times, min, max } = shownRange(param);
	const range = ends ?? (max === undefined ? null : ([min / times, max / times] as const));
	if (!range || range[1] <= range[0]) return null;
	const { keep } = numberView(param);
	const { default: usual } = param;

	if (param.look?.ratio) {
		const at = (kept: number) => Math.log2(Math.max(range[0], Math.min(range[1], kept)));
		return {
			min: at(range[0]),
			max: at(range[1]),
			step: 0.01,
			origin: at(usual),
			position: at,
			value: (position, snap) =>
				snap && Math.abs(position - at(usual)) <= (at(range[1]) - at(range[0])) * SNAP_SHARE
					? usual
					: keep(2 ** position * times),
		};
	}

	const width = range[1] - range[0];
	const keptStep = shownRange(param).step / times;
	return {
		min: range[0],
		max: range[1],
		step: Math.max(keptStep, roundStep(width / STEPS_ACROSS)),
		origin: range[0] < 0 && range[1] > 0 ? 0 : undefined,
		position: (kept) => Math.max(range[0], Math.min(range[1], kept)),
		value: (position, snap) =>
			snap && Math.abs(position - usual) <= width * SNAP_SHARE && usual >= range[0] && usual <= range[1]
				? usual
				: keep(position * times),
	};
}

/** 1, 2 or 5 of a power of ten. */
function roundStep(step: number): number {
	const power = 10 ** Math.floor(Math.log10(step));
	const share = step / power;
	const nice = share <= 1 ? 1 : share <= 2 ? 2 : share <= 5 ? 5 : 10;
	return Number((nice * power).toPrecision(6));
}
