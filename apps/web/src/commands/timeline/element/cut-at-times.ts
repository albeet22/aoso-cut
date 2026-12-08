// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { Command, type CommandResult } from "@/commands/base-command";
import type { SceneTracks } from "@/timeline";
import { EditorCore } from "@/core";
import type { MediaTime } from "@/wasm";
import { SplitElementsCommand } from "./split-elements";

/** Cuts the main-track clips at every given time; one undo step. */
export class CutAtTimesCommand extends Command {
	private savedState: SceneTracks | null = null;
	private cuts = 0;

	constructor(private readonly times: MediaTime[]) {
		super();
	}

	getCutCount(): number {
		return this.cuts;
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		this.savedState = editor.scenes.getActiveScene().tracks;
		this.cuts = 0;
		const sorted = [...new Set(this.times)].sort((a, b) => a - b);
		for (const time of sorted) {
			const main = editor.scenes.getActiveScene().tracks.main;
			const target = main.elements.find(
				(element) =>
					time > element.startTime && time < element.startTime + element.duration,
			);
			if (!target) continue;
			new SplitElementsCommand({
				elements: [{ trackId: main.id, elementId: target.id }],
				splitTime: time,
			}).execute();
			this.cuts++;
		}
		return undefined;
	}

	undo(): void {
		if (this.savedState) {
			EditorCore.getInstance().timeline.updateTracks(this.savedState);
		}
	}
}
