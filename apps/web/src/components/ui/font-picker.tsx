"use client";

import { useState, useMemo, useRef, useEffect, useCallback, type CSSProperties } from "react";
import { List, type RowComponentProps } from "react-window";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { loadFullFont } from "@/fonts/google-fonts";
import { SYSTEM_FONTS } from "@/fonts/system-fonts";
import { BUNDLED_FONT_FAMILIES, BUNDLED_FONTS } from "@/fonts/bundled-fonts";
import { SCRIPT_FONTS } from "@/fonts/script-fonts";
import type { FontAtlas, FontAtlasEntry } from "@/fonts/types";
import { useFontAtlas } from "@/fonts/use-font-atlas";
import { useIsPhone } from "@/utils/phone";
import { cn } from "@/utils/ui";
import { ChevronDown, Search } from "lucide-react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Delete02Icon, TextIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { getAndroid } from "@/android/bridge";
import { addOwnFonts, FONT_FILE_TYPES, loadOwnFont, readOwnFonts, removeOwnFont, useOwnFonts } from "@/fonts/own-fonts";

const FONT_TABS = [
	{ key: "all", label: "All fonts" },
	{ key: "own", label: "My fonts" },
	{ key: "offline", label: "Built-in" },
	{ key: "arabic", label: "Arabic" },
	{ key: "script", label: "Script" },
] as const;

type FontTab = (typeof FONT_TABS)[number]["key"];

const ROW_HEIGHT = 40;
const PREVIEW_SCALE = 0.8;
const LIST_WIDTH = 288;
const MAX_LIST_HEIGHT = 288;
const OVERSCAN = 15;

interface FontPickerProps {
	defaultValue?: string;
	onValueChange?: (value: string) => void;
	className?: string;
}

export function FontPicker({
	defaultValue,
	onValueChange,
	className,
}: FontPickerProps) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [activeTab, setActiveTab] = useState<FontTab>("all");
	const searchInputRef = useRef<HTMLInputElement>(null);
	const { atlas, status, fontNames, retry: handleRetry } = useFontAtlas({ open });
	const ownFamilies = useOwnFonts((state) => state.families);
	const phone = useIsPhone();

	// Each of the person's own fonts is shown in itself.
	useEffect(() => {
		if (!open) return;
		void readOwnFonts().then(() => {
			for (const family of useOwnFonts.getState().families) void loadOwnFont(family);
		});
	}, [open, ownFamilies]);

	const filteredFonts = useMemo(() => {
		// Fonts shipped with the app work offline; list them first.
		const known = new Set(fontNames);
		const builtIn = BUNDLED_FONTS.filter((f) => known.has(f.family));
		const own = new Set(ownFamilies);
		const lists: Record<FontTab, () => string[]> = {
			own: () => ownFamilies,
			offline: () => builtIn.map((f) => f.family),
			arabic: () => builtIn.filter((f) => f.arabic).map((f) => f.family),
			script: () => SCRIPT_FONTS.filter((name) => known.has(name)),
			all: () => [
				...ownFamilies,
				...builtIn.map((f) => f.family),
				...fontNames.filter((n) => !BUNDLED_FONT_FAMILIES.has(n) && !own.has(n)),
			],
		};
		const base = lists[activeTab]();
		if (!search) return base;
		const query = search.toLowerCase();
		return base.filter((name) => name.toLowerCase().includes(query));
	}, [fontNames, ownFamilies, search, activeTab]);

	const listHeight = Math.min(
		MAX_LIST_HEIGHT,
		filteredFonts.length * ROW_HEIGHT,
	);

	const handleSelect = useCallback(
		async ({ family }: { family: string }) => {
			if (!SYSTEM_FONTS.has(family)) {
				try {
					await loadFullFont({ family });
				} catch {
					// ignore load failure, font will fall back to system default
				}
			}
			onValueChange?.(family);
			setOpen(false);
		},
		[onValueChange],
	);

	useEffect(() => {
		if (!open) {
			setSearch("");
			setActiveTab("all");
		}
	}, [open]);

	const activeTabLabel =
		FONT_TABS.find((t) => t.key === activeTab)?.label.toLowerCase() ?? "";

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				className={cn(
					"border-border bg-accent flex h-7 w-full cursor-pointer items-center justify-between gap-1 rounded-md border px-2.5 text-sm whitespace-nowrap focus-visible:border-primary focus-visible:ring-0 focus:outline-hidden",
					className,
				)}
			>
				<div className="flex min-w-0 items-center gap-1.5">
					<span className="text-muted-foreground [&_svg]:size-3.5 shrink-0">
						<HugeiconsIcon icon={TextIcon} />
					</span>
					<span className="truncate" style={{ fontFamily: defaultValue }}>
						{defaultValue ?? "Select a font"}
					</span>
				</div>
				<ChevronDown className="size-3 shrink-0 opacity-50" />
			</PopoverTrigger>
			<PopoverContent
				className="w-72 p-0 overflow-hidden"
				align="start"
				// Beside the inspector on a computer; a phone has no room there.
				side={phone ? "bottom" : "left"}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					// On a phone the keyboard would cover the list.
					if (!phone) searchInputRef.current?.focus();
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					event.stopPropagation();
				}}
			>
				<div className="relative px-3 py-1.5">
					<Search className="absolute start-3 top-1/2 -translate-y-1/2 size-3.5 shrink-0 opacity-50" />
					<Input
						ref={searchInputRef}
						placeholder={`Search ${activeTabLabel}...`}
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						size="xs"
						className="w-full ps-5 bg-transparent border-none! shadow-none!"
					/>
				</div>
				<div className="scrollbar-hidden flex overflow-x-auto border-b px-3">
					{FONT_TABS.map((tab) => (
						<button
							key={tab.key}
							type="button"
							className={cn(
								"shrink-0 px-2.5 py-1.5 text-xs whitespace-nowrap border-b-2",
								activeTab === tab.key
									? "border-foreground text-foreground"
									: "border-transparent text-muted-foreground hover:text-foreground",
							)}
							onClick={() => setActiveTab(tab.key)}
						>
							{tab.label}
						</button>
					))}
				</div>
				{activeTab === "own" && <OwnFonts families={filteredFonts} selected={defaultValue} onSelect={handleSelect} />}
				{activeTab !== "own" && status === "loading" && (
					<div className="py-8 text-center text-sm text-muted-foreground">
						Loading fonts...
					</div>
				)}
				{activeTab !== "own" && status === "error" && (
					<div className="flex flex-col items-center gap-3 py-8 px-4">
						<p className="text-sm text-muted-foreground text-center">
							Failed to load font previews.
						</p>
						<Button variant="outline" size="sm" onClick={handleRetry}>
							Retry
						</Button>
					</div>
				)}
				{activeTab !== "own" &&
					status === "idle" &&
					fontNames.length > 0 &&
					filteredFonts.length === 0 && (
						<div className="py-6 text-center text-sm text-muted-foreground">
							No fonts found.
						</div>
					)}
				{activeTab !== "own" && status === "idle" && atlas && filteredFonts.length > 0 && (
					<List
						rowCount={filteredFonts.length}
						rowHeight={ROW_HEIGHT}
						overscanCount={OVERSCAN}
						rowComponent={FontRow}
						rowProps={{
							atlas,
							filteredFonts,
							selectedFont: defaultValue,
							onFontSelect: handleSelect,
						}}
						style={{ height: listHeight, width: LIST_WIDTH }}
					/>
				)}
			</PopoverContent>
		</Popover>
	);
}

/** The person's own fonts: add files, pick one, take one away. */
function OwnFonts({
	families,
	selected,
	onSelect,
}: {
	families: string[];
	selected: string | undefined;
	onSelect: (params: { family: string }) => void;
}) {
	const files = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [leaving, setLeaving] = useState<string | null>(null);

	const add = async (chosen: File[]) => {
		if (chosen.length === 0) return;
		setBusy(true);
		try {
			const { added, refused } = await addOwnFonts(chosen);
			if (refused.length > 0) toast.error("This file isn't a font the app can use", { description: refused.join(", ") });
			if (added.length > 0) {
				toast.success(`${added.join(", ")} added`);
				onSelect({ family: added[0] });
			}
		} catch (error) {
			toast.error("The font couldn't be saved", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex flex-col" data-own-fonts>
			<div className="p-3">
				<button
					type="button"
					disabled={busy}
					onClick={() => files.current?.click()}
					className="bg-accent hover:bg-muted flex h-9 w-full items-center justify-center gap-2 rounded-md text-sm transition-colors disabled:opacity-50"
				>
					<HugeiconsIcon icon={Add01Icon} className="size-4" />
					<span>Add font files</span>
				</button>
				<input
					ref={files}
					type="file"
					multiple
					// Android knows few of these endings and would show no files at all.
					accept={getAndroid() ? undefined : FONT_FILE_TYPES}
					className="hidden"
					onChange={(event) => {
						const chosen = Array.from(event.target.files ?? []);
						event.target.value = "";
						void add(chosen);
					}}
				/>
			</div>
			{families.length === 0 ? (
				<p className="text-muted-foreground px-3 pb-4 text-xs">TTF, OTF and WOFF files. They stay on this device and work without internet.</p>
			) : (
				<div className="max-h-60 overflow-y-auto pb-1">
					{families.map((family) =>
						leaving === family ? (
							<div key={family} className="bg-accent flex h-10 items-center gap-2 px-3 text-xs">
								<span className="min-w-0 flex-1 truncate">Take this font away?</span>
								<button type="button" className="text-destructive font-medium" onClick={() => void removeOwnFont(family).then(() => setLeaving(null))}>
									Remove
								</button>
								<button type="button" onClick={() => setLeaving(null)}>
									Keep
								</button>
							</div>
						) : (
							<div key={family} className={cn("hover:bg-popover-hover flex h-10 items-center pe-1", family === selected && "bg-popover-hover")}>
								<button
									type="button"
									aria-label={family}
									onClick={() => onSelect({ family })}
									className="h-full min-w-0 flex-1 truncate px-3 text-start text-xl"
									style={{ fontFamily: `"${family}"` }}
									data-no-translate
								>
									{family}
								</button>
								<button
									type="button"
									aria-label="Take this font away"
									title="Take this font away"
									onClick={() => setLeaving(family)}
									className="text-muted-foreground hover:text-foreground flex size-8 shrink-0 items-center justify-center"
								>
									<HugeiconsIcon icon={Delete02Icon} className="size-4" />
								</button>
							</div>
						),
					)}
				</div>
			)}
		</div>
	);
}

function FontSpritePreview({ entry }: { entry: FontAtlasEntry }) {
	return (
		<div
			className="shrink-0"
			style={{
				width: entry.w,
				height: ROW_HEIGHT,
				backgroundColor: "currentColor",
				WebkitMaskImage: `url(/fonts/font-chunk-${entry.ch}.avif)`,
				WebkitMaskPosition: `-${entry.x}px -${entry.y}px`,
				WebkitMaskRepeat: "no-repeat",
				maskImage: `url(/fonts/font-chunk-${entry.ch}.avif)`,
				maskPosition: `-${entry.x}px -${entry.y}px`,
				maskRepeat: "no-repeat",
				transform: `scale(${PREVIEW_SCALE})`,
				transformOrigin: "left center",
			}}
		/>
	);
}

type FontRowProps = {
	atlas: FontAtlas;
	filteredFonts: string[];
	selectedFont: string | undefined;
	onFontSelect: (params: { family: string }) => void;
};

function FontRow({
	index,
	style,
	atlas,
	filteredFonts,
	selectedFont,
	onFontSelect,
}: RowComponentProps<FontRowProps>) {
	const fontName = filteredFonts[index];
	const entry = atlas.fonts[fontName];
	const isSelected = fontName === selectedFont;
	// Without a picture of its name in the list: written in the font itself.
	const isDrawnLive = SYSTEM_FONTS.has(fontName) || !entry;

	return (
		<button
			type="button"
			style={style as CSSProperties}
			className={cn(
				"flex w-full cursor-pointer items-center gap-2 px-3 outline-hidden hover:bg-popover-hover",
				isSelected && "bg-popover-hover",
			)}
			onClick={() => onFontSelect({ family: fontName })}
			onKeyDown={(event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					onFontSelect({ family: fontName });
				}
			}}
			aria-label={fontName}
		>
			<div className="min-w-0 overflow-hidden">
				{isDrawnLive ? (
					<span className="text-xl text-foreground/85" style={{ fontFamily: `"${fontName}"` }}>
						{fontName}
					</span>
				) : (
					<FontSpritePreview entry={entry} />
				)}
			</div>
		</button>
	);
}
