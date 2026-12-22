// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAssetsPanelStore, type Tab } from "@/components/editor/panels/assets/assets-panel-store";
import { OPEN_TOOL_EVENT } from "@/timeline/components/transition-junctions";
import { CATEGORY_TAB, CATEGORY_TITLE, searchEverything, type SearchCategory } from "./catalog";
import { useGlobalSearch } from "./search-store";
import { expectSearchTab } from "./panel-query";

const SHOWN = 8;
const IDEAS = ["glass", "neon", "zoom", "fade", "شفاف", "حب", "whoosh", "gold"];

/** Opens a panel filtered to `query` (on phones, its sheet). */
export function openFiltered(tab: Tab, query: string) {
	expectSearchTab(tab);
	useGlobalSearch.getState().setQuery(query);
	useAssetsPanelStore.getState().setActiveTab(tab);
	window.dispatchEvent(new CustomEvent(OPEN_TOOL_EVENT, { detail: tab }));
}

/**
 * "Search everything": one box for templates, text styles, titles, effects,
 * transitions, animations, filters, sounds and stickers. A result opens its
 * panel showing only what matches, so the cards work as they always do.
 */
export function SearchEverythingButton({ className }: { className?: string }) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const groups = useMemo(() => searchEverything(query), [query]);
	const total = groups.reduce((n, g) => n + g.items.length, 0);

	const go = (category: SearchCategory | "stickers", text: string) => {
		openFiltered(category === "stickers" ? "stickers" : CATEGORY_TAB[category], text);
		setOpen(false);
	};

	return (
		<>
			<Button
				variant="text"
				size="icon"
				className={className}
				aria-label="Search everything"
				title="Search everything"
				onClick={() => {
					setQuery(useGlobalSearch.getState().query);
					setOpen(true);
				}}
				data-search-everything
			>
				<HugeiconsIcon icon={Search01Icon} className="!size-5" />
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					className="flex max-h-[85dvh] flex-col gap-3 p-4 max-[820px]:inset-0 max-[820px]:top-0 max-[820px]:left-0 max-[820px]:h-dvh max-[820px]:max-h-none max-[820px]:w-full max-[820px]:max-w-none max-[820px]:translate-x-0 max-[820px]:translate-y-0 max-[820px]:rounded-none"
					data-rtl-region
					data-search-dialog
				>
					<DialogTitle className="pr-10 text-base">Search everything</DialogTitle>
					<div className="relative">
						<HugeiconsIcon icon={Search01Icon} className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2" />
						<input
							autoFocus
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === "Enter" && groups[0]) go(groups[0].category, query);
							}}
							dir="auto"
							placeholder="Templates, text, effects, transitions, sounds…"
							aria-label="Search"
							className="bg-input border-border/60 focus-visible:border-foreground/50 h-11 w-full rounded-md border ps-9 pe-3 text-sm outline-none"
							data-search-input
						/>
					</div>

					<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-2" data-search-results>
						{query.trim() === "" ? (
							<div className="flex flex-col gap-2">
								<span className="text-muted-foreground text-xs">Try</span>
								<div className="flex flex-wrap gap-1.5">
									{IDEAS.map((idea) => (
										<button key={idea} type="button" className="bg-accent hover:bg-muted rounded-md px-3 py-1.5 text-xs" onClick={() => setQuery(idea)}>
											<span dir="auto">{idea}</span>
										</button>
									))}
								</div>
							</div>
						) : (
							<>
								<span className="text-muted-foreground text-xs" data-search-total>
									{total === 0 ? "Nothing found. Try another word." : total === 1 ? "1 result" : `${total} results`}
								</span>
								{groups.map((group) => (
									<div key={group.category} className="flex flex-col gap-2" data-search-group={group.category}>
										<div className="flex items-center justify-between gap-2">
											<span className="text-sm font-semibold">
												{CATEGORY_TITLE[group.category]} <span className="text-muted-foreground font-normal tabular-nums">{`(${group.items.length})`}</span>
											</span>
											<Button variant="text" size="sm" className="h-7 px-2 text-xs" onClick={() => go(group.category, query)}>
												Show all
											</Button>
										</div>
										<div className="flex flex-wrap gap-1.5">
											{group.items.slice(0, SHOWN).map((item) => (
												<button
													key={item.id}
													type="button"
													className="bg-accent hover:bg-muted rounded-md border border-transparent px-3 py-1.5 text-xs"
													onClick={() => go(group.category, item.name)}
													data-search-item={`${group.category}:${item.id}`}
												>
													{item.name}
												</button>
											))}
											{group.items.length > SHOWN && (
												<button type="button" className="px-2 py-1.5 text-xs underline underline-offset-4" onClick={() => go(group.category, query)}>
													{`+${group.items.length - SHOWN} more`}
												</button>
											)}
										</div>
									</div>
								))}
								<button
									type="button"
									className="bg-accent hover:bg-muted flex items-center gap-2 self-start rounded-md px-3 py-2 text-xs"
									onClick={() => go("stickers", query)}
									data-search-stickers
								>
									<HugeiconsIcon icon={Search01Icon} className="size-3.5" />
									<span>{`Look for “${query.trim()}” in stickers`}</span>
								</button>
							</>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}

/** Shown at the top of a panel while it's filtered by "Search everything". */
export function SearchFilterBanner({ count }: { count: number }) {
	const query = useGlobalSearch((s) => s.query);
	if (!query.trim()) return null;
	return (
		<div className="bg-accent flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs" data-search-banner>
			<span className="min-w-0 truncate">
				<span dir="auto" data-no-translate>{`“${query.trim()}”`}</span>
				<span className="text-muted-foreground">, </span>
				<span className="text-muted-foreground">{count === 1 ? "1 result" : `${count} results`}</span>
			</span>
			<Button variant="text" size="sm" className="h-7 shrink-0 px-2 text-xs" onClick={() => useGlobalSearch.getState().clear()}>
				Show everything
			</Button>
		</div>
	);
}
