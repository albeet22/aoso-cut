import { BaseNode } from "./base-node";
import type { Effect, EffectPass } from "@/effects/types";
import type { Mask } from "@/masks/types";
import type { BlendMode, Transform } from "@/rendering";
import type { RetimeConfig, VisualElement } from "@/timeline";
import type { NodeTransitionSide } from "@/transitions/runtime";
import type { ClipMotion } from "@/motion/definitions";
import type { ClipCrop } from "@/crop/crop";
import type { ClipColorFilter } from "@/filters/definitions";
import type { ClipFx } from "@/fx/definitions";
import type { ClipGrade } from "@/grade/types";
import type { StabilizeData, TrackingData } from "@/tracking/types";
import type { ClipStyle } from "@/clip-style/style";
import type { FxLayer } from "@/fx/layers";
import type { Edges } from "@/stage/engine";
import type { FrameSize } from "@/stage/matrix";
import type { Flight } from "@/stage/place";
import type { Rig } from "@/stage/rig";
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
	/** Set when the filter changes through keyframes. */
	movingFilter?: { still: ClipColorFilter | undefined };
	/** Colour grade (wheels, curves, HSL, LUT). */
	grade?: ClipGrade;
	/** What is cut off the edges (video and image clips). */
	crop?: ClipCrop;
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
	/** What carries this layer and which cameras look at it. */
	rig?: Rig;
	/** How long the shutter stays open while it moves, in frames. */
	motionBlur?: number;
	/** What is around the picture: more of it, if not nothing. */
	edges?: Edges;
}

export interface ResolvedVisualNodeState {
	localTime: number;
	transform: Transform;
	opacity: number;
	effectPasses: EffectPass[][];
	transition?: TransitionFrame | null;
	/** The clip's masks at this moment. */
	masks?: Mask[];
	/** What is around the picture at this moment. */
	edges?: Edges;
	/** Set when the layer cannot be placed flat: it is drawn into the frame first. */
	flight?: Flight;
	/** The layer's size before its transform, in pixels of the frame. */
	plane?: FrameSize;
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
