import { Command, type CommandResult } from "@/commands/base-command";
import { EditorCore } from "@/core";
import type { MediaAsset } from "@/media/types";
import { buildWaveformSourceKey } from "@/media/waveform-summary";
import { storageService } from "@/services/storage/service";
import { videoCache } from "@/services/video-cache/service";
import { waveformCache } from "@/services/waveform-cache/service";
import { hasMediaId } from "@/timeline/element-utils";
import type { SceneTracks, TimelineElement, TScene } from "@/timeline";

/** The file is gone from every scene, so its clips go from every scene too. */
export function withoutMediaClips({
	scenes,
	assetId,
}: {
	scenes: TScene[];
	assetId: string;
}): TScene[] {
	const usesAsset = (element: TimelineElement) =>
		hasMediaId(element) && element.mediaId === assetId;
	const clean = <T extends { elements: TimelineElement[] }>(track: T): T =>
		track.elements.some(usesAsset)
			? { ...track, elements: track.elements.filter((element) => !usesAsset(element)) }
			: track;
	return scenes.map((scene) => {
		const tracks = {
			overlay: scene.tracks.overlay.map((track) => clean(track as never)) as SceneTracks["overlay"],
			main: clean(scene.tracks.main as never) as SceneTracks["main"],
			audio: scene.tracks.audio.map((track) => clean(track as never)) as SceneTracks["audio"],
		};
		const changed =
			tracks.main !== scene.tracks.main ||
			tracks.overlay.some((track, i) => track !== scene.tracks.overlay[i]) ||
			tracks.audio.some((track, i) => track !== scene.tracks.audio[i]);
		if (!changed) return scene;
		return {
			...scene,
			tracks: {
				...tracks,
				overlay: tracks.overlay.filter((track) => track.elements.length > 0),
				audio: tracks.audio.filter((track) => track.elements.length > 0),
			},
		};
	});
}

export class RemoveMediaAssetCommand extends Command {
	private savedScenes: TScene[] | null = null;
	private removedAsset: MediaAsset | null = null;
	private removedIndex = 0;

	constructor({
		projectId,
		assetId,
	}: {
		projectId: string;
		assetId: string;
	}) {
		super();
		this.projectId = projectId;
		this.assetId = assetId;
	}

	private projectId: string;
	private assetId: string;

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		const assets = editor.media.getAssets();

		this.savedScenes = null;
		this.removedIndex = assets.findIndex((media) => media.id === this.assetId);
		this.removedAsset = assets[this.removedIndex] ?? null;

		if (!this.removedAsset) {
			console.error("Media asset not found:", this.assetId);
			return;
		}

		// Its object URLs stay valid: Undo puts the same asset back.
		videoCache.clearVideo({ mediaId: this.assetId });
		waveformCache.clearSource({
			sourceKey: buildWaveformSourceKey({
				kind: "media",
				id: this.assetId,
			}),
		});

		const scenes = editor.scenes.getScenes();
		const cleaned = withoutMediaClips({ scenes, assetId: this.assetId });
		if (cleaned.some((scene, i) => scene !== scenes[i])) {
			this.savedScenes = scenes;
			editor.scenes.setScenes({ scenes: cleaned });
		}
		editor.media.setAssets({
			assets: assets.filter((media) => media.id !== this.assetId),
		});

		storageService
			.deleteMediaAsset({ projectId: this.projectId, id: this.assetId })
			.catch((error) => {
				console.error("Failed to delete media item:", error);
			});

		if (!this.savedScenes) return undefined;
		return {
			selection: {
				selectedElements: [],
				selectedKeyframes: [],
				keyframeSelectionAnchor: null,
				selectedMaskPoints: null,
			},
		};
	}

	undo(): void {
		const editor = EditorCore.getInstance();

		if (this.removedAsset) {
			const restored = this.removedAsset;
			// Files imported since then stay.
			const assets = editor.media.getAssets().filter((a) => a.id !== this.assetId);
			const at = Math.min(this.removedIndex, assets.length);
			editor.media.setAssets({
				assets: [...assets.slice(0, at), restored, ...assets.slice(at)],
			});

			storageService
				.saveMediaAsset({
					projectId: this.projectId,
					mediaAsset: restored,
				})
				.catch((error) => {
					console.error("Failed to restore media item on undo:", error);
				});
		}

		if (this.savedScenes) {
			editor.scenes.setScenes({ scenes: this.savedScenes });
		}
	}
}
