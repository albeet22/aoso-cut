import type {
	AnimationPath,
	ElementAnimations,
} from "@/animation/types";
import type { TimelineTrack } from "@/timeline";
import { getElementKeyframes } from "@/animation";
import { CAMERA_PARAMS } from "@/stage/camera";
import { KEYFRAME_LANE_HEIGHT_PX } from "./layout";

export interface ExpandedRow {
	propertyPath: AnimationPath;
	label: string;
}

interface PropertyGroupDefinition {
	matchesPath: (path: AnimationPath) => boolean;
}

const PROPERTY_GROUPS: PropertyGroupDefinition[] = [
	{ matchesPath: (path) => path.startsWith("transform.") || path === "opacity" },
	{ matchesPath: (path) => ["volume", "color", "fontSize", "letterSpacing", "lineHeight"].includes(path) },
	{ matchesPath: (path) => path.startsWith("background.") },
	{ matchesPath: (path) => path.startsWith("params.") },
	{ matchesPath: (path) => path.startsWith("effects.") },
	{ matchesPath: (path) => path.startsWith("camera.") },
	{ matchesPath: (path) => path.startsWith("mask.") },
	{ matchesPath: (path) => /^(fx|filter|style)\./.test(path) || path === "amount" || path === "intensity" },
];

const PROPERTY_LABELS: Partial<Record<string, string>> = {
	"transform.positionX": "Position X",
	"transform.positionY": "Position Y",
	"transform.scaleX": "Scale X",
	"transform.scaleY": "Scale Y",
	"transform.rotate": "Rotation",
	"transform.turnY": "Turn sideways",
	"transform.turnX": "Turn up or down",
	"transform.depth": "Depth",
	amount: "Strength",
	intensity: "Strength",
	"mask.centerX": "Mask X",
	"mask.centerY": "Mask Y",
	"mask.width": "Mask width",
	"mask.height": "Mask height",
	"mask.scale": "Mask size",
	"mask.rotation": "Mask turn",
	"mask.feather": "Mask feather",
	"mask.strokeWidth": "Mask outline",
	"mask.fontSize": "Mask font size",
	"fx.amount": "Effect strength",
	"filter.intensity": "Filter strength",
	"filter.brightness": "Brightness",
	"filter.contrast": "Contrast",
	"filter.saturation": "Saturation",
	"filter.warmth": "Warmth",
	"filter.hue": "Hue",
	"filter.fade": "Faded look",
	"style.radius": "Rounded corners",
	"style.border": "Border",
	"style.shadowBlur": "Shadow softness",
	"style.shadowDistance": "Shadow distance",
	opacity: "Opacity",
	volume: "Volume",
	color: "Color",
	fontSize: "Font size",
	letterSpacing: "Letter spacing",
	lineHeight: "Line height",
	"background.color": "BG Color",
	"background.paddingX": "BG Pad X",
	"background.paddingY": "BG Pad Y",
	"background.offsetX": "BG Offset X",
	"background.offsetY": "BG Offset Y",
	"background.cornerRadius": "Corner Radius",
};

export function getPropertyLabel(path: AnimationPath): string {
	// Which mask or effect it is does not matter for its name.
	const name = path.replace(/^(mask|fx)\.[^.]+\./, "$1.");
	if (PROPERTY_LABELS[name]) return PROPERTY_LABELS[name];
	const ofCamera = CAMERA_PARAMS.find((param) => param.key === path);
	if (ofCamera) return ofCamera.label;
	if (path.startsWith("params.")) return path.slice("params.".length);
	if (path.startsWith("effects.")) {
		const parts = path.split(".");
		return parts[parts.length - 1];
	}
	return path;
}

export function getExpandedRows({
	animations,
}: {
	animations: ElementAnimations | undefined;
}): ExpandedRow[] {
	const keyframes = getElementKeyframes({ animations });
	const propertyPaths = [...new Set(keyframes.map((kf) => kf.propertyPath))];
	if (propertyPaths.length === 0) return [];

	const rows: ExpandedRow[] = [];

	for (const group of PROPERTY_GROUPS) {
		const groupPaths = propertyPaths.filter((path) =>
			group.matchesPath(path),
		);
		for (const path of groupPaths) {
			rows.push({ propertyPath: path, label: getPropertyLabel(path) });
		}
	}

	return rows;
}

export function getExpansionHeight({ rows }: { rows: ExpandedRow[] }): number {
	return rows.length * KEYFRAME_LANE_HEIGHT_PX;
}

export function computeTrackExpansionHeight({
	track,
	expandedElementIds,
}: {
	track: TimelineTrack;
	expandedElementIds: Set<string>;
}): number {
	let maxHeight = 0;
	for (const element of track.elements) {
		if (!expandedElementIds.has(element.id)) continue;
		const rows = getExpandedRows({ animations: element.animations });
		maxHeight = Math.max(maxHeight, getExpansionHeight({ rows }));
	}
	return maxHeight;
}

export function getTrackExpandedRows({
	track,
	expandedElementIds,
}: {
	track: TimelineTrack;
	expandedElementIds: Set<string>;
}): ExpandedRow[] {
	let maxHeight = 0;
	let maxRows: ExpandedRow[] = [];

	for (const element of track.elements) {
		if (!expandedElementIds.has(element.id)) continue;
		const rows = getExpandedRows({ animations: element.animations });
		const height = getExpansionHeight({ rows });
		if (height > maxHeight) {
			maxHeight = height;
			maxRows = rows;
		}
	}

	return maxRows;
}
