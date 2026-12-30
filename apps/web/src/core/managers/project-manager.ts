import type { EditorCore } from "@/core";
import type { TCanvasSize } from "@/project/types";
import type {
	TProject,
	TProjectMetadata,
	TProjectSortKey,
	TProjectSortOption,
	TProjectSettings,
	TTimelineViewState,
} from "@/project/types";
import type { ExportOptions, ExportResult, ExportState } from "@/export";
import { storageService } from "@/services/storage/service";
import { toast } from "sonner";
import { generateUUID } from "@/utils/id";
import { UpdateProjectSettingsCommand } from "@/commands/project";
import { DEFAULT_BACKGROUND_COLOR } from "@/background/color";
import { DEFAULT_CANVAS_SIZE } from "@/canvas/sizes";
import { DEFAULT_FPS } from "@/fps/defaults";
import { buildDefaultScene, getProjectDurationFromScenes } from "@/timeline/scenes";
import { buildScene } from "@/services/renderer/scene-builder";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import {
	CURRENT_PROJECT_VERSION,
	migrations,
	runStorageMigrations,
	type MigrationProgress,
} from "@/services/storage/migrations";
import { findMissingFonts, loadFonts } from "@/fonts/google-fonts";
import { DEFAULTS } from "@/timeline/defaults";
import { getElementFontFamilies } from "@/timeline/element-utils";
import { beginWork, reportWork } from "@/android/work";
import { recordExport } from "@/export/interrupted";
import { getRaisedProjectFpsForImportedMedia } from "@/fps/utils";
import { isPhoneLayout } from "@/utils/phone";
import type { MediaAsset } from "@/media/types";

/** Leaving never waits longer than this for the project picture. */
const EXIT_THUMBNAIL_TIMEOUT_MS = 5000;

export interface MigrationState {
	isMigrating: boolean;
	fromVersion: number | null;
	toVersion: number | null;
	projectName: string | null;
}

export class ProjectManager {
	private active: TProject | null = null;
	private savedProjects: TProjectMetadata[] = [];
	private isLoading = true;
	private isInitialized = false;
	private invalidProjectIds = new Set<string>();
	private storageMigrationPromise: Promise<void> | null = null;
	private listeners = new Set<() => void>();
	private migrationState: MigrationState = {
		isMigrating: false,
		fromVersion: null,
		toVersion: null,
		projectName: null,
	};
	private exportState: ExportState = {
		isExporting: false,
		progress: 0,
		result: null,
	};
	private exportCancelRequested = false;
	/** Goes up with every loadProject, so an older load that finishes late is ignored. */
	private loadToken = 0;
	/** The last save failed (and the person was told). */
	private saveFailed = false;

	constructor(private editor: EditorCore) {}

	private async ensureStorageMigrations(): Promise<void> {
		if (this.storageMigrationPromise) {
			await this.storageMigrationPromise;
			return;
		}

		this.storageMigrationPromise = (async () => {
			await runStorageMigrations({
				migrations,
				onProgress: (progress: MigrationProgress) => {
					this.migrationState = progress;
					this.notify();
				},
			});
		})();

		await this.storageMigrationPromise;
	}

	/** Leaves the open project safely: its last changes are saved, its undo history and playback end with it. */
	private async leaveCurrentProject(): Promise<void> {
		if (this.active && this.editor.scenes.getScenes().length > 0) {
			await this.editor.save.flushIfDirty();
		}
		this.resetSession();
	}

	/** Nothing of one project may carry over to the next (undo would paste its timeline there). */
	private resetSession(): void {
		this.editor.save.cancelPending();
		if (this.editor.playback.getIsPlaying()) this.editor.playback.pause();
		this.editor.timeline.discardPreview();
		this.editor.command.clear();
		this.editor.selection.clearSelection();
	}

	/** `canvasSize`: a frame picked beforehand; without it the first clip sets the frame. */
	async createNewProject({ name, canvasSize }: { name: string; canvasSize?: TCanvasSize }): Promise<string> {
		await this.leaveCurrentProject();
		const mainScene = buildDefaultScene({ name: "Main scene", isMain: true });
		const newProject: TProject = {
			metadata: {
				id: generateUUID(),
				name,
				duration: getProjectDurationFromScenes({ scenes: [mainScene] }),
				createdAt: new Date(),
				updatedAt: new Date(),
			},
			scenes: [mainScene],
			currentSceneId: mainScene.id,
			settings: {
				fps: DEFAULT_FPS,
				canvasSize: canvasSize ?? DEFAULT_CANVAS_SIZE,
				canvasSizeMode: "preset",
				...(canvasSize ? { canvasChosen: true } : {}),
				lastCustomCanvasSize: null,
				originalCanvasSize: null,
				background: {
					type: "color",
					color: DEFAULT_BACKGROUND_COLOR,
				},
			},
			version: CURRENT_PROJECT_VERSION,
		};

		this.active = newProject;
		this.notify();

		this.editor.media.clearAllAssets();
		this.editor.scenes.initializeScenes({
			scenes: newProject.scenes,
			currentSceneId: newProject.currentSceneId,
		});

		try {
			await storageService.saveProject({ project: newProject });
			this.updateMetadata(newProject);

			return newProject.metadata.id;
		} catch (error) {
			toast.error("Failed to save new project");
			throw error;
		}
	}

	async loadProject({ id }: { id: string }): Promise<void> {
		if (!this.isInitialized) {
			this.isLoading = true;
			this.notify();
		}

		// Opening another project while this one still loads: only the last one counts.
		this.loadToken += 1;
		const token = this.loadToken;
		await this.leaveCurrentProject();
		if (token !== this.loadToken) return;
		this.editor.save.pause();
		await this.ensureStorageMigrations();
		this.active = null;
		this.editor.media.clearAllAssets();
		this.editor.scenes.clearScenes();

		try {
			const result = await storageService.loadProject({ id });
			if (token !== this.loadToken) return;
			if (!result) {
				throw new Error(`Project with id ${id} not found`);
			}

			const project = result.project;

			this.active = project;
			this.notify();

			// Also covers a project with no scenes left: it gets an empty main scene.
			this.editor.scenes.initializeScenes({
				scenes: project.scenes ?? [],
				currentSceneId: project.currentSceneId,
			});

			await this.editor.media.loadProjectMedia({ projectId: id });
			if (token !== this.loadToken) return;

			const families = [
				...new Set((project.scenes ?? []).flatMap((scene) => getElementFontFamilies({ tracks: scene.tracks }))),
			];
			void findMissingFonts(families).then((missing) => {
				if (missing.length === 0 || token !== this.loadToken) return;
				toast.warning(`This project uses fonts you don't have: ${missing.join(", ")}`, {
					description: "Add their files from the font list of any text.",
					duration: 12000,
				});
			});
			await loadFonts({ families });

			if (!project.metadata.thumbnail) {
				try {
					const didUpdateThumbnail = await this.updateThumbnailFromTimeline();
					if (didUpdateThumbnail) {
						await this.saveCurrentProject();
					}
				} catch (error) {
					console.error("Failed to generate project thumbnail:", error);
				}
			}
		} catch (error) {
			if (token !== this.loadToken) return;
			console.error("Failed to load project:", error);
			throw error;
		} finally {
			if (token === this.loadToken) {
				this.isLoading = false;
				this.notify();
				this.editor.save.resume();
			}
		}
	}

	async saveCurrentProject(): Promise<void> {
		if (!this.active) return;
		const scenes = this.editor.scenes.getScenes();
		// Every project has at least its main scene. None means the project is
		// being closed or loaded: saving now would wipe it.
		if (scenes.length === 0) return;

		try {
			const snapshot = {
				...this.active,
				scenes,
				metadata: {
					...this.active.metadata,
					duration: getProjectDurationFromScenes({ scenes }),
					updatedAt: new Date(),
				},
			};

			await storageService.saveProject({ project: snapshot });
			this.saveFailed = false;
			// Keep what changed while it was being written, and don't bring back a
			// project that was closed meanwhile.
			const current = this.active as TProject | null;
			if (current?.metadata.id === snapshot.metadata.id) {
				this.active = {
					...current,
					metadata: {
						...current.metadata,
						duration: snapshot.metadata.duration,
						updatedAt: snapshot.metadata.updatedAt,
					},
				};
			}
			this.updateMetadata(snapshot);
		} catch (error) {
			console.error("Failed to save project:", error);
			// Say it once, not on every automatic save.
			if (!this.saveFailed) {
				this.saveFailed = true;
				toast.error("Your changes couldn't be saved", {
					description: storageService.isQuotaExceededError({ error })
						? "The device is out of space. Free some up, then change anything to save again."
						: "Change anything to try again.",
					duration: 10000,
				});
			}
		}
	}

	async export({ options }: { options: ExportOptions }): Promise<ExportResult> {
		// What the preview shows is what is exported, a change still being made too.
		this.editor.timeline.commitPreview();
		// Playing on would fight the export for the phone's video decoders.
		if (isPhoneLayout()) this.editor.playback.pause();
		// Whatever happens on the way, the project is safe.
		await this.editor.save.flushIfDirty().catch(() => {});
		this.exportCancelRequested = false;
		this.exportState = { isExporting: true, progress: 0, result: null };
		this.notify();

		const endWork = beginWork();
		const endRecord = recordExport({ projectId: this.active?.metadata.id ?? "" });
		const result = await this.editor.renderer
			.exportProject({
				options,
				onProgress: ({ progress }) => {
					this.exportState = { ...this.exportState, progress };
					this.notify();
					reportWork(progress);
				},
				onCancel: () => this.exportCancelRequested,
			})
			.finally(() => {
				endRecord();
				endWork();
			});

		this.exportState = {
			isExporting: false,
			progress: this.exportState.progress,
			result,
		};
		this.notify();

		return result;
	}

	cancelExport(): void {
		this.exportCancelRequested = true;
	}

	clearExportState(): void {
		this.exportState = { isExporting: false, progress: 0, result: null };
		this.notify();
	}

	getExportState(): ExportState {
		return this.exportState;
	}

	async loadAllProjects(): Promise<void> {
		if (!this.isInitialized) {
			this.isLoading = true;
			this.notify();
		}

		try {
			await this.ensureStorageMigrations();
			try {
				const metadata = await storageService.loadAllProjectsMetadata();
				this.savedProjects = metadata;
				this.notify();
			} catch (error) {
				console.error("Failed to load projects:", error);
			} finally {
				this.isLoading = false;
				this.isInitialized = true;
				this.notify();
			}
		} catch (error) {
			console.error("Failed to run migrations:", error);
			this.isLoading = false;
			this.isInitialized = true;
			this.notify();
		}
	}

	async deleteProjects({ ids }: { ids: string[] }): Promise<void> {
		const uniqueIds = Array.from(new Set(ids));
		if (uniqueIds.length === 0) return;

		try {
			await Promise.all(
				uniqueIds.map((id) =>
					Promise.all([
						storageService.deleteProjectMedia({ projectId: id }),
						storageService.deleteProject({ id }),
					]),
				),
			);

			const idSet = new Set(uniqueIds);
			this.savedProjects = this.savedProjects.filter(
				(project) => !idSet.has(project.id),
			);

			const shouldClearActive =
				this.active && idSet.has(this.active.metadata.id);

			if (shouldClearActive) this.closeProject();

			this.notify();
		} catch (error) {
			console.error("Failed to delete projects:", error);
			toast.error("Couldn't delete the project", {
				description: error instanceof Error ? error.message : "Please try again",
			});
		}
	}

	/** The editor page went away (Back button, a link): save what's left, then close the project. */
	async suspendProject({ id }: { id: string }): Promise<void> {
		if (this.active?.metadata.id !== id) return;
		const token = this.loadToken;
		await this.editor.save.flushIfDirty();
		const current = this.active as TProject | null;
		if (token === this.loadToken && current?.metadata.id === id) this.closeProject();
	}

	closeProject(): void {
		this.resetSession();
		this.active = null;
		this.notify();

		this.editor.media.clearAllAssets();
		this.editor.scenes.clearScenes();
		// Clearing the scenes counts as a change; there is nothing left to save.
		this.editor.save.cancelPending();
	}

	async renameProject({
		id,
		name,
	}: {
		id: string;
		name: string;
	}): Promise<void> {
		// The open project: what is on disk may be older than what is on screen.
		if (this.active?.metadata.id === id) {
			this.active = {
				...this.active,
				metadata: { ...this.active.metadata, name, updatedAt: new Date() },
			};
			this.updateMetadata(this.active);
			await this.editor.save.flush();
			return;
		}
		try {
			const result = await storageService.loadProject({ id });
			if (!result) {
				toast.error("Project not found", {
					description: "Please try again",
				});
				return;
			}

			const updatedProject: TProject = {
				...result.project,
				metadata: {
					...result.project.metadata,
					name,
					updatedAt: new Date(),
				},
			};

			await storageService.saveProject({ project: updatedProject });
			this.updateMetadata(updatedProject);
		} catch (error) {
			console.error("Failed to rename project:", error);
			toast.error("Failed to rename project", {
				description:
					error instanceof Error ? error.message : "Please try again",
			});
		}
	}

	async duplicateProjects({ ids }: { ids: string[] }): Promise<string[]> {
		const uniqueIds = Array.from(new Set(ids));
		if (uniqueIds.length === 0) return [];

		try {
			const getDuplicateBaseName = ({ name }: { name: string }) => {
				const match = name.match(/^\((\d+)\)\s+(.+)$/);
				const number = match ? Number.parseInt(match[1], 10) : null;
				const baseName = match ? match[2] : name;
				return { baseName, number };
			};

			const loadResults = await Promise.all(
				uniqueIds.map(async (projectId) => {
					const result = await storageService.loadProject({ id: projectId });
					return { projectId, project: result?.project ?? null };
				}),
			);

			const missingProjectIds = loadResults
				.filter((result) => !result.project)
				.map((result) => result.projectId);

			if (missingProjectIds.length > 0) {
				toast.error(
					missingProjectIds.length === 1
						? "Project not found"
						: "Projects not found",
					{
						description:
							missingProjectIds.length === 1
								? "Please try again"
								: "Some projects could not be found",
					},
				);
				throw new Error(`Projects not found: ${missingProjectIds.join(", ")}`);
			}

			const projectsToDuplicate = loadResults.flatMap((result) =>
				result.project ? [result.project] : [],
			);

			const maxNumberByBaseName = new Map<string, number>();

			for (const project of this.savedProjects) {
				const { baseName, number } = getDuplicateBaseName({
					name: project.name,
				});

				if (number === null) continue;

				const currentMax = maxNumberByBaseName.get(baseName);
				if (currentMax === undefined || number > currentMax) {
					maxNumberByBaseName.set(baseName, number);
				}
			}

			const nextNumberByBaseName = new Map<string, number>();
			for (const [baseName, maxNumber] of maxNumberByBaseName) {
				nextNumberByBaseName.set(baseName, maxNumber + 1);
			}

			const duplicationPlans = projectsToDuplicate.map((project) => {
				const { baseName } = getDuplicateBaseName({
					name: project.metadata.name,
				});
				const nextNumber = nextNumberByBaseName.get(baseName) ?? 1;
				nextNumberByBaseName.set(baseName, nextNumber + 1);

				const newProjectId = generateUUID();
				const newProject: TProject = {
					...project,
					metadata: {
						...project.metadata,
						id: newProjectId,
						name: `(${nextNumber}) ${baseName}`,
						createdAt: new Date(),
						updatedAt: new Date(),
					},
				};

				return {
					newProjectId,
					newProject,
					sourceProjectId: project.metadata.id,
				};
			});

			await Promise.all(
				duplicationPlans.map(({ newProject }) =>
					storageService.saveProject({ project: newProject }),
				),
			);

			await Promise.all(
				duplicationPlans.map(async ({ sourceProjectId, newProjectId }) => {
					const sourceMediaAssets = await storageService.loadAllMediaAssets({
						projectId: sourceProjectId,
					});

					await Promise.all(
						sourceMediaAssets.map((mediaAsset) =>
							storageService.saveMediaAsset({
								projectId: newProjectId,
								mediaAsset,
							}),
						),
					);
				}),
			);

			for (const { newProject } of duplicationPlans) {
				this.updateMetadata(newProject);
			}

			return duplicationPlans.map((plan) => plan.newProjectId);
		} catch (error) {
			console.error("Failed to duplicate projects:", error);
			toast.error("Failed to duplicate projects", {
				description:
					error instanceof Error ? error.message : "Please try again",
			});
			throw error;
		}
	}

	async updateSettings({
		settings,
		pushHistory = true,
	}: {
		settings: Partial<TProjectSettings>;
		pushHistory?: boolean;
	}): Promise<void> {
		if (!this.active) return;

		// A frame set here was asked for; only the first clip on an empty
		// timeline sets one by itself, and it says so.
		const chosen = settings.canvasSize !== undefined && settings.canvasChosen === undefined;
		const command = new UpdateProjectSettingsCommand(chosen ? { ...settings, canvasChosen: true } : settings);
		if (pushHistory) {
			this.editor.command.execute({ command });
			return;
		}

		command.execute();
	}

	ratchetFpsForImportedMedia({
		importedAssets,
	}: {
		importedAssets: Array<Pick<MediaAsset, "type" | "fps">>;
	}): import("opencut-wasm").FrameRate | null {
		if (!this.active) return null;

		const nextFps = getRaisedProjectFpsForImportedMedia({
			currentFps: this.active.settings.fps,
			importedAssets,
		});
		if (nextFps === null) return null;

		new UpdateProjectSettingsCommand({ fps: nextFps }).execute();
		return nextFps;
	}

	async updateThumbnail({ thumbnail }: { thumbnail: string }): Promise<void> {
		if (!this.active) return;

		const updatedProject: TProject = {
			...this.active,
			metadata: { ...this.active.metadata, thumbnail, updatedAt: new Date() },
		};
		this.active = updatedProject;
		this.notify();
		this.updateMetadata(updatedProject);
		this.editor.save.markDirty();
	}

	async prepareExit(): Promise<void> {
		if (!this.active) return;

		// The work first; the picture for the project list is a bonus.
		await this.editor.save.flush();
		try {
			const didUpdateThumbnail = await Promise.race([
				this.updateThumbnailFromTimeline(),
				new Promise<false>((resolve) => setTimeout(() => resolve(false), EXIT_THUMBNAIL_TIMEOUT_MS)),
			]);
			if (didUpdateThumbnail) await this.editor.save.flush();
		} catch (error) {
			console.error("Failed to generate project thumbnail on exit:", error);
		}
	}

	getFilteredAndSortedProjects({
		searchQuery,
		sortOption,
	}: {
		searchQuery: string;
		sortOption: TProjectSortOption;
	}): TProjectMetadata[] {
		const filteredProjects = this.savedProjects.filter((project) =>
			project.name.toLowerCase().includes(searchQuery.toLowerCase()),
		);

		const [key, order] = sortOption.split("-") as [
			TProjectSortKey,
			"asc" | "desc",
		];

		const sortedProjects = [...filteredProjects].sort((a, b) => {
			const aValue = a[key];
			const bValue = b[key];

			if (order === "asc") {
				if (aValue < bValue) return -1;
				if (aValue > bValue) return 1;
				return 0;
			}
			if (aValue > bValue) return -1;
			if (aValue < bValue) return 1;
			return 0;
		});

		return sortedProjects;
	}

	isInvalidProjectId({ id }: { id: string }): boolean {
		return this.invalidProjectIds.has(id);
	}

	markProjectIdAsInvalid({ id }: { id: string }): void {
		this.invalidProjectIds.add(id);
		this.notify();
	}

	clearInvalidProjectIds(): void {
		this.invalidProjectIds.clear();
		this.notify();
	}

	getActive(): TProject {
		if (!this.active) {
			throw new Error("No active project");
		}
		return this.active;
	}

	/**
	 * for agents:
	 * in most cases, the project is guaranteed to be active, in which getActive() should be used instead.
	 * for very rare cases, this function may be used.
	 */
	getActiveOrNull(): TProject | null {
		return this.active;
	}

	getTimelineViewState(): TTimelineViewState {
		return this.active?.timelineViewState ?? DEFAULTS.timeline.viewState;
	}

	setTimelineViewState({ viewState }: { viewState: TTimelineViewState }): void {
		if (!this.active) return;
		this.active = {
			...this.active,
			timelineViewState: viewState ?? undefined,
		};
		this.editor.save.markDirty();
		this.notify();
	}

	getSavedProjects(): TProjectMetadata[] {
		return this.savedProjects;
	}

	getIsLoading(): boolean {
		return this.isLoading;
	}

	getIsInitialized(): boolean {
		return this.isInitialized;
	}

	getMigrationState(): MigrationState {
		return this.migrationState;
	}

	setActiveProject({ project }: { project: TProject }): void {
		this.active = project;
		this.notify();
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private async updateThumbnailFromTimeline(): Promise<boolean> {
		if (!this.active) return false;
		const projectId = this.active.metadata.id;

		const tracks = this.editor.scenes.getActiveScene().tracks;
		const mediaAssets = this.editor.media.getAssets();
		const duration = this.editor.timeline.getTotalDuration();
		// An empty timeline has nothing worth showing.
		if (!duration) return false;
		const { canvasSize, background } = this.active.settings;

		const scene = buildScene({
			tracks,
			mediaAssets,
			duration: duration || 1,
			canvasSize,
			background,
		});

		const renderer = new CanvasRenderer({
			width: canvasSize.width,
			height: canvasSize.height,
			fps: this.active.settings.fps,
		});

		const tempCanvas = document.createElement("canvas");
		tempCanvas.width = canvasSize.width;
		tempCanvas.height = canvasSize.height;

		await renderer.renderToCanvas({
			node: scene,
			time: 0,
			targetCanvas: tempCanvas,
		});

		// A small JPEG (~30 KB): a full-size PNG made every project several MB
		// heavier to save and the project list slower to open.
		const scale = Math.min(1, 480 / Math.max(canvasSize.width, canvasSize.height));
		const small = document.createElement("canvas");
		small.width = Math.max(1, Math.round(canvasSize.width * scale));
		small.height = Math.max(1, Math.round(canvasSize.height * scale));
		const smallCtx = small.getContext("2d");
		if (!smallCtx) return false;
		smallCtx.imageSmoothingQuality = "high";
		smallCtx.drawImage(tempCanvas, 0, 0, small.width, small.height);
		const thumbnailDataUrl = small.toDataURL("image/jpeg", 0.8);

		// It may have been closed (or another one opened) while drawing.
		if ((this.active as TProject | null)?.metadata.id !== projectId) return false;
		await this.updateThumbnail({ thumbnail: thumbnailDataUrl });
		return true;
	}

	private updateMetadata(project: TProject): void {
		const index = this.savedProjects.findIndex(
			(p) => p.id === project.metadata.id,
		);

		if (index !== -1) {
			this.savedProjects = this.savedProjects.with(index, project.metadata);
		} else {
			this.savedProjects = [project.metadata, ...this.savedProjects];
		}

		this.notify();
	}

	private notify(): void {
		this.listeners.forEach((fn) => {
			fn();
		});
	}
}
