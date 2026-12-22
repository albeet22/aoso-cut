"use client";

import * as React from "react";
import { Slider as SliderPrimitive } from "radix-ui";

import { cn } from "@/utils/ui";

type Ends = { min?: number; max?: number };

/** Where a value sits between the slider's ends, in percent. */
function share({ value, min = 0, max = 100 }: Ends & { value: number }): number {
	return max > min ? (Math.min(max, Math.max(min, value)) - min) / (max - min) * 100 : 0;
}

/** The filled part between the mark and the cap. */
function spanFrom({
	origin,
	value,
	defaultValue,
	min,
	max,
}: Ends & { origin: number; value?: number[]; defaultValue?: number[] }): React.CSSProperties {
	const mark = share({ value: origin, min, max });
	const cap = share({ value: (value ?? defaultValue)?.[0] ?? origin, min, max });
	return { left: `${Math.min(mark, cap)}%`, width: `${Math.abs(cap - mark)}%` };
}

/**
 * Drawn like a fader on a mixing desk: a thin slot and a flat cap. With an
 * `origin` (0 for "left or right", "less or more") the slot is marked there
 * and fills from that mark to the cap instead of from its end.
 */
const Slider = React.forwardRef<
	React.ElementRef<typeof SliderPrimitive.Root>,
	React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
		className?: string;
		origin?: number;
		/** What the value is called, where the slider's own number says little ("150%"). */
		valueText?: string;
	}
>(({ className, origin, valueText, ...props }, ref) => (
	<SliderPrimitive.Root
		ref={ref}
		className={cn(
			"relative flex w-full touch-none items-center select-none",
			className,
		)}
		{...props}
		// A finger taken over by the system (a call, the back gesture) lets go here.
		onPointerCancel={(event) => {
			props.onPointerCancel?.(event);
			if (props.value) props.onValueCommit?.(props.value);
		}}
	>
		{origin !== undefined && (
			<span
				aria-hidden
				className="bg-muted-foreground/60 absolute h-[9px] w-px -translate-x-1/2"
				style={{ left: `${share({ min: props.min, max: props.max, value: origin })}%` }}
			/>
		)}
		<SliderPrimitive.Track className="bg-muted relative h-[3px] w-full grow overflow-hidden">
			{origin === undefined ? (
				<SliderPrimitive.Range className="bg-foreground/70 absolute h-full" />
			) : (
				<span className="bg-foreground/70 absolute h-full" style={spanFrom({ origin, ...props })} />
			)}
		</SliderPrimitive.Track>
		<SliderPrimitive.Thumb
			aria-label={props["aria-label"]}
			aria-valuetext={valueText}
			className="bg-foreground focus-visible:ring-ring focus-visible:ring-offset-background relative block h-4 w-[7px] rounded-[2px] after:absolute after:-inset-3 focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50"
		/>
	</SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
