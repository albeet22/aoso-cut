// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef, useState } from "react";
import { ScrollRow } from "@/components/editor/scroll-row";
import { cn } from "@/utils/ui";

export interface Category {
	key: string;
	title: string;
}

/** The section a library shows: one of its categories, or null for all of them. */
export function useCategory(searching: boolean): [string | null, (key: string | null) => void] {
	const [category, setCategory] = useState<string | null>(null);
	// A search looks everywhere.
	return [searching ? null : category, setCategory];
}

/**
 * Search, then the categories, which stay in reach while the library scrolls.
 * Goes straight into the scrolling column, so the row can stick to its top.
 */
export function LibraryToolbar({
	query,
	onQuery,
	placeholder,
	categories,
	category,
	onCategory,
	children,
}: {
	query: string;
	onQuery: (query: string) => void;
	placeholder: string;
	categories: Category[];
	category: string | null;
	onCategory: (key: string | null) => void;
	/** Under the search box: anything else that changes what the library shows. */
	children?: React.ReactNode;
}) {
	const box = useRef<HTMLInputElement>(null);
	return (
		<>
			<div className="flex flex-col gap-2">
				<div className="relative">
					<input
						ref={box}
						value={query}
						onChange={(event) => onQuery(event.target.value)}
						placeholder={placeholder}
						className="bg-input border-border/60 focus:border-foreground/50 h-9 w-full rounded-md border ps-3 pe-9 text-sm outline-none"
					/>
					{query && (
						<button
							type="button"
							aria-label="Clear search"
							onClick={() => {
								onQuery("");
								box.current?.focus();
							}}
							className="text-muted-foreground hover:text-foreground absolute inset-y-0 end-0 flex w-9 items-center justify-center"
						>
							<HugeiconsIcon icon={Cancel01Icon} className="size-4" />
						</button>
					)}
				</div>
				{children}
			</div>
			{!query && (
				<div className="bg-background sticky -top-1 z-10 -mx-3 -my-2 px-3 py-2" data-library-toolbar>
					<ScrollRow label="Categories" className="scrollbar-hidden flex gap-1.5 overflow-x-auto" data-categories>
						{[{ key: null, title: "All" }, ...categories].map(({ key, title }) => (
							<button
								key={key ?? "all"}
								type="button"
								aria-pressed={category === key}
								onClick={() => onCategory(key)}
								className={cn(
									"shrink-0 rounded-md px-3 py-1.5 text-xs whitespace-nowrap transition-colors",
									category === key ? "bg-foreground text-background font-medium" : "bg-accent hover:bg-muted",
								)}
							>
								{title}
							</button>
						))}
					</ScrollRow>
				</div>
			)}
		</>
	);
}

/** A search without results. */
export function NothingFound() {
	return <p className="text-muted-foreground py-6 text-center text-sm">Nothing found. Try another word.</p>;
}
