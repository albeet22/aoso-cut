// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import type { ReactNode } from "react";
import { cn } from "@/utils/ui";

/** Set on the card that stands for a family: tapping it lays its variants out. */
export interface Stack {
	name: string;
	count: number;
	open: boolean;
	toggle: () => void;
}

/**
 * A card of any library: its picture, then its name. A family shows the edges
 * of the cards under it, and how many there are.
 */
export function LibraryCard({
	name,
	active = false,
	stack,
	disabled,
	onPick,
	onHover,
	children,
}: {
	name: string;
	active?: boolean;
	stack?: Stack;
	disabled?: boolean;
	onPick: () => void;
	onHover?: (hovered: boolean) => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={stack ? stack.toggle : onPick}
			onMouseEnter={onHover && (() => onHover(true))}
			onMouseLeave={onHover && (() => onHover(false))}
			aria-expanded={stack?.open}
			title={stack?.name ?? name}
			data-stack={stack ? stack.name : undefined}
			className={cn(
				"hover:bg-accent flex min-w-0 flex-col gap-1 rounded-md p-1 pt-0.5 text-start transition-colors disabled:opacity-50",
				active && "ring-foreground bg-accent ring-1",
				stack?.open && "bg-accent",
			)}
		>
			<span className="relative block w-full pt-1.5">
				{stack && !stack.open && (
					<>
						<span className="bg-foreground/20 absolute inset-x-2.5 top-0 h-2 rounded-t-sm" />
						<span className="bg-foreground/40 absolute inset-x-1 top-[3px] h-2 rounded-t-sm" />
					</>
				)}
				<span className="relative block">{children}</span>
			</span>
			<span className="flex w-full items-baseline gap-1 px-0.5 text-[11px]">
				<span className="truncate">{stack?.name ?? name}</span>
				{stack && <span className="text-muted-foreground ms-auto tabular-nums">{stack.count}</span>}
			</span>
		</button>
	);
}
