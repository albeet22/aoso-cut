// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { cn } from "@/utils/ui";

/** One of the makers above the templates. */
export function MakerTile({
	icon,
	title,
	hint,
	active = false,
	disabled,
	onClick,
}: {
	icon: IconSvgElement;
	title: string;
	/** What it needs, on hover. */
	hint: string;
	/** Its options are open below. */
	active?: boolean;
	disabled?: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			data-maker
			disabled={disabled}
			onClick={onClick}
			title={hint}
			aria-expanded={active || undefined}
			className={cn(
				"bg-accent hover:bg-muted flex min-w-0 flex-col items-center gap-1.5 rounded-md px-1 pt-3 pb-2.5 transition-colors disabled:opacity-50",
				active && "bg-foreground text-background hover:bg-foreground",
			)}
		>
			<HugeiconsIcon icon={icon} className="size-5" strokeWidth={1.5} />
			<span className="text-center text-xs leading-tight text-balance">{title}</span>
		</button>
	);
}
