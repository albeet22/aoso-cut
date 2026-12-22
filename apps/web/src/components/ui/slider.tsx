"use client";

import * as React from "react";
import { Slider as SliderPrimitive } from "radix-ui";

import { cn } from "@/utils/ui";

/** Drawn like a fader on a mixing desk: a thin slot and a flat cap. */
const Slider = React.forwardRef<
	React.ElementRef<typeof SliderPrimitive.Root>,
	React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
		className?: string;
	}
>(({ className, ...props }, ref) => (
	<SliderPrimitive.Root
		ref={ref}
		className={cn(
			"relative flex w-full touch-none items-center select-none",
			className,
		)}
		{...props}
	>
		<SliderPrimitive.Track className="bg-muted relative h-[3px] w-full grow overflow-hidden">
			<SliderPrimitive.Range className="bg-foreground/70 absolute h-full" />
		</SliderPrimitive.Track>
		<SliderPrimitive.Thumb className="bg-foreground focus-visible:ring-ring focus-visible:ring-offset-background relative block h-4 w-[7px] rounded-[2px] after:absolute after:-inset-3 focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50" />
	</SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
