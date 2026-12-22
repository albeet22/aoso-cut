// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/utils/ui";

/** Which sides have items out of view, measured on screen so it works in both directions. */
function hiddenSides(row: HTMLElement): { left: boolean; right: boolean } {
	const kids = Array.from(row.children) as HTMLElement[];
	if (kids.length === 0) return { left: false, right: false };
	const box = row.getBoundingClientRect();
	let min = Number.POSITIVE_INFINITY;
	let max = Number.NEGATIVE_INFINITY;
	for (const kid of [kids[0], kids[kids.length - 1]]) {
		const r = kid.getBoundingClientRect();
		min = Math.min(min, r.left);
		max = Math.max(max, r.right);
	}
	return { left: min < box.left - 2, right: max > box.right + 2 };
}

/**
 * A row of buttons that scrolls sideways (the phone's tools bar). An arrow on
 * a side means more is there: tap it, or swipe. The first time, the row slides
 * a little to show that it moves.
 */
export function ScrollRow({
	className,
	children,
	nudgeKey,
	label,
	...rest
}: React.HTMLAttributes<HTMLElement> & { nudgeKey?: string; label: string } & Record<`data-${string}`, unknown>) {
	const rowRef = useRef<HTMLElement | null>(null);
	const [more, setMore] = useState({ left: false, right: false });

	const measure = useCallback(() => {
		const row = rowRef.current;
		if (!row) return;
		const next = hiddenSides(row);
		setMore((current) => (current.left === next.left && current.right === next.right ? current : next));
	}, []);

	useEffect(() => {
		const row = rowRef.current;
		if (!row) return;
		measure();
		row.addEventListener("scroll", measure, { passive: true });
		const observer = new ResizeObserver(measure);
		observer.observe(row);
		return () => {
			row.removeEventListener("scroll", measure);
			observer.disconnect();
		};
	}, [measure]);

	// Once ever: slide toward the hidden tools and back.
	useEffect(() => {
		if (!nudgeKey) return;
		let seen = false;
		try {
			seen = localStorage.getItem(nudgeKey) === "1";
		} catch {
			seen = true;
		}
		if (seen) return;
		const timers: ReturnType<typeof setTimeout>[] = [];
		timers.push(
			setTimeout(() => {
				const row = rowRef.current;
				if (!row) return;
				const sides = hiddenSides(row);
				if (!sides.left && !sides.right) return;
				const step = sides.left ? -120 : 120;
				row.scrollBy({ left: step, behavior: "smooth" });
				timers.push(setTimeout(() => row.scrollBy({ left: -step, behavior: "smooth" }), 900));
				try {
					localStorage.setItem(nudgeKey, "1");
				} catch {
					// Shown again next time.
				}
			}, 1200),
		);
		return () => timers.forEach(clearTimeout);
	}, [nudgeKey]);

	const scroll = (direction: -1 | 1) => {
		const row = rowRef.current;
		if (row) row.scrollBy({ left: direction * row.clientWidth * 0.7, behavior: "smooth" });
	};

	return (
		<div className="relative shrink-0 sideways:col-span-full">
			<nav ref={rowRef} aria-label={label} className={className} {...rest}>
				{children}
			</nav>
			{(["left", "right"] as const).map((side) =>
				more[side] ? (
					<button
						key={side}
						type="button"
						aria-label="More tools"
						onClick={() => scroll(side === "left" ? -1 : 1)}
						className={cn(
							"text-foreground absolute inset-y-px z-10 flex w-8 items-center justify-center",
							side === "left"
								? "from-background via-background/90 left-0 bg-gradient-to-r to-transparent pe-1"
								: "from-background via-background/90 right-0 bg-gradient-to-l to-transparent ps-1",
						)}
						data-more={side}
					>
						<HugeiconsIcon icon={side === "left" ? ArrowLeft01Icon : ArrowRight01Icon} className="size-5" strokeWidth={2.5} />
					</button>
				) : null,
			)}
		</div>
	);
}
