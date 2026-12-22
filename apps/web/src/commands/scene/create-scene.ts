import { Command, type CommandResult } from "@/commands/base-command";
import { EditorCore } from "@/core";
import type { TScene } from "@/timeline";
import { buildDefaultScene } from "@/timeline/scenes";

export class CreateSceneCommand extends Command {
	private savedScenes: TScene[] | null = null;
	private createdScene: TScene | null = null;

	constructor({
		name,
		isMain = false,
		copyOf,
	}: {
		name: string;
		isMain?: boolean;
		/** The scene to start from, instead of an empty one. */
		copyOf?: string;
	}) {
		super();
		this.name = name;
		this.isMain = isMain;
		this.copyOf = copyOf;
	}

	private name: string;
	private isMain: boolean;
	private copyOf: string | undefined;

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		this.savedScenes = [...editor.scenes.getScenes()];

		// Redo brings back the same scene: later steps belong to its id.
		this.createdScene ??= this.build(this.savedScenes);

		const updatedScenes = [...this.savedScenes, this.createdScene];
		editor.scenes.setScenes({ scenes: updatedScenes });
		return undefined;
	}

	private build(scenes: TScene[]): TScene {
		const scene = buildDefaultScene({ name: this.name, isMain: this.isMain });
		const source = scenes.find((candidate) => candidate.id === this.copyOf);
		// Nothing changes a clip in place, so both scenes can start from the same ones.
		return source ? { ...scene, tracks: source.tracks, bookmarks: source.bookmarks } : scene;
	}

	undo(): void {
		if (this.savedScenes) {
			const editor = EditorCore.getInstance();
			editor.scenes.setScenes({ scenes: this.savedScenes });
		}
	}

	getSceneId(): string {
		return this.createdScene?.id ?? "";
	}
}
