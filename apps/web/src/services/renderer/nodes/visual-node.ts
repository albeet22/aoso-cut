import { BaseNode } from "./base-node";
import type { Effect, EffectPass } from "@/effects/types";
import type { Mask } from "@/masks/types";
import type { BlendMode, Transform } from "@/rendering";
import type { RetimeConfig, VisualElement } from "@/timeline";
import type { NodeTransitionSide } from "@/transitions/runtime";
import type { ClipMotion } from "@/motion/definitions";
import type { ClipFx } from "@/fx/definitions";
import type { ClipGrade } from "@/grade/types";
import type { StabilizeData, TrackingData } from "@/tracking/types";
import type { ClipStyle } from "@/clip-style/style";
import type { FxLayer } from "@/fx/layers";
import type { TransitionFrame } from "@/transitions/definitions";

export interface VisualNodeParams {
	duration: number;
	timeOffset: number;
	trimStart: number;
	trimEnd: number;
	retime?: RetimeConfig;
	transform: Transform;
	animations?: VisualElement["animations"];
	opacity: number;
	blendMode?: BlendMode;
	effects?: Effect[];
	masks?: Mask[];
	transitions?: NodeTransitionSide[];
	/** CSS filter string for colour filters; empty = none. */
	colorFilterCss?: string;
	/** Colour grade (wheels, curves, HSL, LUT). */
	grade?: ClipGrade;
	/** Camera-shake correction (video clips). */
	stabilize?: StabilizeData;
	/** Tracked object (moves privacy blur areas). */
	tracking?: TrackingData;
	/** Rounded corners, border and shadow (video and image clips). */
	clipStyle?: ClipStyle;
	/** In / Out / Loop clip animation. */
	motion?: ClipMotion;
	/** Clip video effects. */
	videoFx?: ClipFx[];
	/** Effect clips on tracks above this clip (applied while active). */
	fxLayers?: FxLayer[];
}

export interface ResolvedVisualNodeState {
	localTime: number;
	transform: Transform;
	opacity: number;
	effectPasses: EffectPass[][];
	transition?: TransitionFrame | null;
	/** How strongly a soft copy of the clip fills the frame behind a transition (0 or none: no copy). */
	behind?: number;
}

export interface ResolvedVisualSourceNodeState extends ResolvedVisualNodeState {
	source: CanvasImageSource;
	sourceWidth: number;
	sourceHeight: number;
}

export abstract class VisualNode<
	Params extends VisualNodeParams = VisualNodeParams,
	Resolved extends ResolvedVisualNodeState = ResolvedVisualNodeState,
> extends BaseNode<Params, Resolved> {}
