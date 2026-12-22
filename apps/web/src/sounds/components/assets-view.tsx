"use client";

import { useEffect, useRef, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { importFilesToTimeline } from "@/media/quick-import";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MusicNote01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { BuiltInSoundsView } from "@/sfx/components/built-in-sounds";
import { PanelHeader } from "@/components/editor/panels/assets/views/base-panel";
import { MusicView } from "@/music/components/music-view";
import { TextToSpeechSection } from "@/tts/tts-section";
import { useTtsDraft } from "@/tts/draft";
import { useGlobalSearch } from "@/search/search-store";

/** Picks sounds or music from the device and puts them on the timeline at the playhead. */
function ImportAudioButton() {
	const editor = useEditor();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	return (
		<>
			<Button
				className="w-full gap-2"
				disabled={busy}
				onClick={() => input.current?.click()}
			>
				<HugeiconsIcon icon={MusicNote01Icon} className="size-4" />
				Import audio from your device
			</Button>
			<input
				ref={input}
				type="file"
				accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac"
				multiple
				className="hidden"
				onChange={(event) => {
					const files = Array.from(event.target.files ?? []);
					event.target.value = "";
					if (files.length === 0) return;
					setBusy(true);
					void importFilesToTimeline({ editor, files })
						.catch((error) => console.error("Couldn't import the audio:", error))
						.finally(() => setBusy(false));
				}}
			/>
		</>
	);
}

export function SoundsView() {
	// Text sent from a text clip ("Read aloud") opens "Text to speech".
	const hasDraft = useTtsDraft((s) => s.text !== "");
	const searching = useGlobalSearch((q) => q.query.trim().length > 0);
	const [tab, setTab] = useState(hasDraft ? "speech" : "built-in");
	useEffect(() => {
		if (hasDraft) setTab("speech");
	}, [hasDraft]);
	// A search from "Search everything" looks in the built-in sounds.
	useEffect(() => {
		if (searching) setTab("built-in");
	}, [searching]);
	return (
		<div className="flex h-full flex-col">
			<PanelHeader title="Sounds" />
			<div className="px-3 pt-1">
				<ImportAudioButton />
			</div>
			<Tabs value={tab} onValueChange={setTab} variant="underline" className="flex h-full min-h-0 flex-col">
				<div className="px-3 pt-3 pb-3">
					<TabsList className="scrollbar-hidden max-w-full overflow-x-auto overflow-y-hidden px-0">
						<TabsTrigger value="speech" data-tts-tab>Speak text</TabsTrigger>
						<TabsTrigger value="built-in">Built-in</TabsTrigger>
						<TabsTrigger value="music">Music</TabsTrigger>
					</TabsList>
				</div>
				<TabsContent value="speech" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3 pt-0">
					<TextToSpeechSection />
				</TabsContent>
				<TabsContent
					value="built-in"
					className="mt-0 flex min-h-0 flex-1 flex-col px-3 pb-3"
				>
					<BuiltInSoundsView />
				</TabsContent>
				<TabsContent
					value="music"
					className="mt-0 flex min-h-0 flex-1 flex-col px-3 pb-3"
				>
					<MusicView />
				</TabsContent>
			</Tabs>
		</div>
	);
}
