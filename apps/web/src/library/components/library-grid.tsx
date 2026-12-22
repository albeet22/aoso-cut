// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Fragment, type ReactNode, useMemo, useState } from "react";
import { groupFamilies } from "@/library/families";
import type { Stack } from "./library-card";

/**
 * A library's cards. Families take one card; tapping it opens a tray under
 * that row with every variant. While searching, everything found is laid out.
 */
export function LibraryGrid<T extends { id: string }>({
	items,
	familyOf,
	flat = false,
	min = 92,
	isActive,
	lead,
	children,
}: {
	items: readonly T[];
	familyOf?: (item: T) => string | null;
	/** Every item on its own card (a search). */
	flat?: boolean;
	/** The narrowest a card may be. */
	min?: number;
	isActive?: (item: T) => boolean;
	/** Cards before the library's own ("None"). */
	lead?: ReactNode;
	children: (item: T, stack?: Stack) => ReactNode;
}) {
	const [open, setOpen] = useState<string | null>(null);
	const entries = useMemo(
		() => (flat || !familyOf ? items.map((item) => ({ name: "", items: [item] })) : groupFamilies(items, familyOf)),
		[items, familyOf, flat],
	);
	const columns = { gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))` };

	return (
		<div className="grid grid-flow-dense gap-x-2 gap-y-1.5" style={columns}>
			{lead}
			{entries.map(({ name, items: members }) => {
				const [first] = members;
				if (members.length === 1) return <Fragment key={first.id}>{children(first)}</Fragment>;
				const isOpen = open === name;
				// The card shows the variant in use, if one is.
				const face = (isActive && members.find(isActive)) ?? first;
				return (
					<Fragment key={name}>
						{children(face, {
							name,
							count: members.length,
							open: isOpen,
							toggle: () => setOpen(isOpen ? null : name),
						})}
						{isOpen && (
							<div className="bg-accent/60 col-span-full grid gap-x-2 gap-y-1 rounded-md p-1.5" style={columns} data-variants={name}>
								{members.map((item) => (
									<Fragment key={item.id}>{children(item)}</Fragment>
								))}
							</div>
						)}
					</Fragment>
				);
			})}
		</div>
	);
}
