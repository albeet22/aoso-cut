// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, PauseIcon, PlayIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTimeFromSeconds } from "@/wasm";
import { encodeWav } from "@/audio-effects/voiceover";
import { knownSfxSeconds, renderSfx, SFX_CATEGORIES, SFX_LIBRARY, type SfxDefinition } from "@/sfx/library";
import { SFX_RATE } from "@/sfx/synth";
import { cn } from "@/utils/ui";
import { usePanelQuery } from "@/search/panel-query";
import { makeMatcher } from "@/search/catalog";
import { groupFamilies, soundFamily } from "@/library/families";
import { LibraryToolbar, NothingFound, useCategory } from "@/library/components/library-toolbar";


/** Original, synthesised sound effects that work offline. */
export function BuiltInSoundsView() {
	const editor = useEditor();
	const [query, setQuery] = usePanelQuery();
	const searching = query.trim().length > 0;
	const [category, setCategory] = useCategory(searching);
	/** The family laid out, as "category/name". */
	const [open, setOpen] = useState<string | null>(null);
	const [playing, setPlaying] = useState<string | null>(null);
	const [adding, setAdding] = useState<string | null>(null);
	const context = useRef<AudioContext | null>(null);
	const source = useRef<AudioBufferSourceNode | null>(null);

	useEffect(
		() => () => {
			source.current?.stop();
			void context.current?.close().catch(() => {});
		},
		[],
	);

	const list = useMemo(() => {
		const matches = makeMatcher(query);
		return SFX_LIBRARY.filter((s) => matches(s.name, s.keywords, s.category));
	}, [query]);

	const stop = () => {
		source.current?.stop();
		source.current = null;
		setPlaying(null);
	};

	const play = (sfx: SfxDefinition) => {
		if (playing === sfx.id) {
			stop();
			return;
		}
		stop();
		const channels = renderSfx(sfx.id);
		if (!channels) return;
		context.current ??= new AudioContext();
		const ctx = context.current;
		const audio = ctx.createBuffer(channels.length, channels[0].length, SFX_RATE);
		channels.forEach((data, c) => audio.copyToChannel(data as Float32Array<ArrayBuffer>, c));
		const node = ctx.createBufferSource();
		node.buffer = audio;
		node.connect(ctx.destination);
		node.onended = () => {
			if (source.current === node) {
				source.current = null;
				setPlaying(null);
			}
		};
		node.start();
		source.current = node;
		setPlaying(sfx.id);
	};

	const add = async (sfx: SfxDefinition) => {
		const channels = renderSfx(sfx.id);
		if (!channels) return;
		setAdding(sfx.id);
		try {
			const seconds = channels[0].length / SFX_RATE;
			const file = new File([encodeWav(channels, SFX_RATE)], `${sfx.name}.wav`, { type: "audio/wav" });
			const [processed] = await processMediaAssets({ files: [file] });
			if (!processed) throw new Error("Could not prepare the sound");
			const asset = await editor.media.addMediaAsset({
				projectId: editor.project.getActive().metadata.id,
				asset: { ...processed, duration: processed.duration ?? seconds },
			});
			if (!asset) throw new Error("Could not save the sound");
			editor.timeline.insertElement({
				element: buildElementFromMedia({
					mediaId: asset.id,
					mediaType: "audio",
					name: sfx.name,
					duration: mediaTimeFromSeconds({ seconds }),
					startTime: editor.playback.getCurrentTime(),
				}),
				placement: { mode: "auto", trackType: "audio" },
			});
			toast.success(`${sfx.name} added`);
		} catch (error) {
			toast.error("Couldn't add the sound", {
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setAdding(null);
		}
	};

	const row = (sfx: SfxDefinition, inFamily = false) => (
		<div
			key={sfx.id}
			className={cn("hover:bg-accent flex items-center gap-2 rounded-md px-1.5 py-1", playing === sfx.id && "bg-accent", inFamily && "ms-4")}
		>
			<button
				type="button"
				aria-label={playing === sfx.id ? "Stop" : "Play"}
				onClick={() => play(sfx)}
				className="bg-accent flex size-8 shrink-0 items-center justify-center rounded-md"
			>
				<HugeiconsIcon icon={playing === sfx.id ? PauseIcon : PlayIcon} size={14} />
			</button>
			<span className="flex-1 truncate text-sm">{sfx.name}</span>
			{/* The length shows once the sound has been made (played or added). */}
			{knownSfxSeconds(sfx.id) !== null && (
				<span className="text-muted-foreground text-xs" dir="ltr">
					{`${(knownSfxSeconds(sfx.id) ?? 0).toFixed(1)}s`}
				</span>
			)}
			<button
				type="button"
				aria-label="Add to timeline"
				title="Add to timeline"
				disabled={adding !== null}
				onClick={() => void add(sfx)}
				className="hover:bg-accent flex size-8 shrink-0 items-center justify-center rounded-md"
			>
				<HugeiconsIcon icon={PlusSignIcon} size={14} />
			</button>
		</div>
	);

	return (
		<div className="scrollbar-hidden -mx-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pt-1 pb-4">
			<LibraryToolbar
				query={query}
				onQuery={setQuery}
				placeholder="Search sound effects"
				categories={SFX_CATEGORIES}
				category={category}
				onCategory={setCategory}
			/>
			<div className="flex flex-col gap-4">
				{category === null && !searching && (
					<p className="text-muted-foreground text-xs">
						Made by AOSO CUT: free to use in any video, no internet needed.
					</p>
				)}
				{SFX_CATEGORIES.filter((group) => category === null || group.key === category).map((group) => {
					const items = list.filter((s) => s.category === group.key);
					if (items.length === 0) return null;
					return (
						<div key={group.key} className="flex flex-col gap-1">
							<span className="text-muted-foreground text-xs font-medium">{group.title}</span>
							{groupFamilies(items, searching ? () => null : soundFamily).map(({ name, items: members }) => {
								if (members.length === 1) return row(members[0]);
								const key = `${group.key}/${name}`;
								const isOpen = open === key;
								return (
									<Fragment key={key}>
										<button
											type="button"
											aria-expanded={isOpen}
											onClick={() => setOpen(isOpen ? null : key)}
											className={cn("hover:bg-accent flex items-center gap-2 rounded-md px-1.5 py-1 text-start", isOpen && "bg-accent")}
										>
											<span className="flex size-8 shrink-0 items-center justify-center">
												<HugeiconsIcon icon={ArrowDown01Icon} size={16} className={cn("transition-transform", isOpen && "rotate-180")} />
											</span>
											<span className="flex-1 truncate text-sm">{name}</span>
											<span className="text-muted-foreground pe-2.5 text-xs tabular-nums">{members.length}</span>
										</button>
										{isOpen && members.map((sfx) => row(sfx, true))}
									</Fragment>
								);
							})}
						</div>
					);
				})}
				{list.length === 0 && (
					<NothingFound />
				)}
			</div>
		</div>
	);
}
