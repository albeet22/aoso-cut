import type { ClipGrade } from "@/grade/types";
import type { CompoundInfo } from "@/compound/tracks";
import type { StabilizeData, TrackingData } from "@/tracking/types";
import type { ClipStyle } from "@/clip-style/style";
import type { TextReveal } from "@/text/reveal";
import type { SpeedCurve } from "@/retime/curve";
import type { VoiceEffect } from "@/audio-effects/voice-effects";
import type { AudioEq, AudioDuck, AudioLoudness } from "@/audio-effects/smart-audio";
import type { ClipFx } from "@/fx/definitions";
import type { ClipCrop } from "@/crop/crop";
import type { LayerLink } from "@/stage/rig";
import type { ClipMotion } from "@/motion/definitions";
import type { ClipColorFilter } from "@/filters/definitions";
import type { ElementAnimations } from "@/animation/types";
import type { Effect } from "@/effects/types";
import type { Mask } from "@/masks/types";
import type { ParamValues } from "@/params";
import type { MediaTime } from "@/wasm";

export type ElementRef = {
	trackId: string;
	elementId: string;
};

export interface Bookmark {
	time: MediaTime;
	note?: string;
	color?: string;
	duration?: MediaTime;
}

export interface TScene {
	id: string;
	name: string;
	isMain: boolean;
	tracks: SceneTracks;
	bookmarks: Bookmark[];
	createdAt: Date;
	updatedAt: Date;
}

export type TrackType = "video" | "text" | "audio" | "graphic" | "effect";

interface BaseTrack {
	id: string;
	name: string;
}

/** Mixer settings shared by tracks that carry sound. */
export interface TrackMix {
	/** Left/right balance, -1 .. 1. */
	pan?: number;
	/** Track volume as a gain multiplier (1 = unchanged, 0..2). */
	volume?: number;
	/** When any track is soloed, only soloed tracks are heard. */
	solo?: boolean;
	/** Clips on a locked track can't be moved, trimmed or deleted. */
	locked?: boolean;
	/** Colour label shown on the track header and its clips. */
	color?: string;
	/** Row height preset. */
	height?: "small" | "normal" | "large";
}

export interface VideoTrack extends BaseTrack, TrackMix {
	type: "video";
	elements: (VideoElement | ImageElement)[];
	muted: boolean;
	hidden: boolean;
}

export interface TextTrack extends BaseTrack, Pick<TrackMix, "locked" | "color" | "height"> {
	type: "text";
	elements: TextElement[];
	hidden: boolean;
}

export interface AudioTrack extends BaseTrack, TrackMix {
	type: "audio";
	elements: AudioElement[];
	muted: boolean;
}

export interface GraphicTrack extends BaseTrack, Pick<TrackMix, "locked" | "color" | "height"> {
	type: "graphic";
	elements: (StickerElement | GraphicElement)[];
	hidden: boolean;
}

export interface EffectTrack extends BaseTrack, Pick<TrackMix, "locked" | "color" | "height"> {
	type: "effect";
	elements: EffectElement[];
	hidden: boolean;
}

export type TimelineTrack =
	| VideoTrack
	| TextTrack
	| AudioTrack
	| GraphicTrack
	| EffectTrack;

export type OverlayTrack = VideoTrack | TextTrack | GraphicTrack | EffectTrack;

export interface SceneTracks {
	overlay: OverlayTrack[];
	main: VideoTrack;
	audio: AudioTrack[];
}

export interface RetimeConfig {
	rate: number;
	maintainPitch?: boolean;
	/** Speed that changes along the clip; when set, `rate` is not used. */
	curve?: SpeedCurve;
	/** Blend neighbouring frames when slowed down (default on). */
	smooth?: boolean;
}

interface BaseAudioElement extends BaseTimelineElement {
	type: "audio";
	buffer?: AudioBuffer;
	retime?: RetimeConfig;
	/** Voice changer / echo / noise reduction applied to the clip's sound. */
	voiceEffect?: VoiceEffect;
	/** Three-band equaliser. */
	eq?: AudioEq;
	/** Gain that brings the clip to the loudness target. */
	loudness?: AudioLoudness;
	/** Turn this clip down while voices play. */
	duck?: AudioDuck;
	/** Detected music beats (seconds in the source file). */
	beats?: BeatMarkers;
}

export interface UploadAudioElement extends BaseAudioElement {
	sourceType: "upload";
	mediaId: string;
}

export interface LibraryAudioElement extends BaseAudioElement {
	sourceType: "library";
	sourceUrl: string;
}

export type AudioElement = UploadAudioElement | LibraryAudioElement;

interface BaseTimelineElement {
	/** Transient: the track's mixer gain, set only while mixing sound (never saved). */
	mixGain?: number;
	/** Transient: the track's pan, set only while mixing sound (never saved). */
	mixPan?: number;
	/** Left/right balance of the clip's sound, -1 (left) .. 1 (right). */
	pan?: number;
	id: string;
	name: string;
	duration: MediaTime;
	startTime: MediaTime;
	trimStart: MediaTime;
	trimEnd: MediaTime;
	sourceDuration?: MediaTime;
	animations?: ElementAnimations;
	params: ParamValues;
	/** The clip this one was cut from, if it is not the first piece. */
	pieceOf?: string;
	/** The clip that carries this one: it moves, turns and grows along with it. */
	link?: LayerLink;
	/** What is cut off its edges (video and image clips). */
	crop?: ClipCrop;
	/** Shows only where another clip is. */
	matte?: LayerMatte;
	/** Transition played on the cut into this clip (duration in seconds). */
	transitionIn?: TransitionInstance;
	/** Colour filter / adjustments (video and image clips). */
	colorFilter?: ClipColorFilter;
	/** Colour grading: wheels, curves, HSL and LUT (video and image clips). */
	grade?: ClipGrade;
	/** Rounded corners, border and shadow (video and image clips). */
	clipStyle?: ClipStyle;
	/** In / Out / Loop animation presets. */
	motion?: ClipMotion;
	/** Clip video effects (WebGL), applied before compositing. */
	videoFx?: ClipFx[];
}

export interface LayerMatte {
	/** The clip it shows through; that one is not drawn itself. */
	by: string;
	/** Where that clip is, or where it is bright. */
	from: "shape" | "light";
	inverted?: boolean;
}

export interface BeatMarkers {
	/** Beat times in seconds of the source media. */
	times: number[];
	bpm: number;
	/** Show every Nth beat (1, 2 or 4). */
	step?: number;
}

export interface TransitionInstance {
	type: string;
	duration: number;
}

export interface VideoElement extends BaseTimelineElement {
	type: "video";
	mediaId: string;
	/** Voice changer / echo / noise reduction applied to the clip's sound. */
	voiceEffect?: VoiceEffect;
	/** Three-band equaliser. */
	eq?: AudioEq;
	/** Gain that brings the clip to the loudness target. */
	loudness?: AudioLoudness;
	/** Turn this clip down while voices play. */
	duck?: AudioDuck;
	/** Detected music beats (seconds in the source file). */
	beats?: BeatMarkers;
	/** Set on a reversed clip: the original footage, so Reverse can be undone. */
	reversedFrom?: {
		mediaId: string;
		trimStart: MediaTime;
		trimEnd: MediaTime;
		sourceDuration?: MediaTime;
	};
	isSourceAudioEnabled?: boolean;
	hidden?: boolean;
	/** Set on a compound clip: the clips it was made from. */
	compound?: CompoundInfo;
	/** Camera-shake correction from "Stabilize". */
	stabilize?: StabilizeData;
	/** Path of an object followed with "Track motion". */
	tracking?: TrackingData;
	retime?: RetimeConfig;
	effects?: Effect[];
	masks?: Mask[];
}

export interface ImageElement extends BaseTimelineElement {
	type: "image";
	mediaId: string;
	hidden?: boolean;
	effects?: Effect[];
	masks?: Mask[];
}

export interface TextElement extends BaseTimelineElement {
	type: "text";
	hidden?: boolean;
	effects?: Effect[];
	/** Animated caption reveal (typewriter, word by word, karaoke). */
	textReveal?: TextReveal;
	/** Letter-by-letter animation. */
	letterAnim?: import("@/text/letters").LetterAnim;
}

export interface StickerElement extends BaseTimelineElement {
	type: "sticker";
	stickerId: string;
	/** Natural dimensions of the sticker asset, stored at insert time. Used by renderer and preview bounds to avoid split-brain geometry. */
	intrinsicWidth?: number;
	intrinsicHeight?: number;
	hidden?: boolean;
	effects?: Effect[];
}

export interface GraphicElement extends BaseTimelineElement {
	type: "graphic";
	definitionId: string;
	hidden?: boolean;
	effects?: Effect[];
	masks?: Mask[];
}

export interface EffectElement extends BaseTimelineElement {
	type: "effect";
	effectType: string;
}

export type ElementUpdatePatch = { params?: Partial<ParamValues> };

export type TimelineElement =
	| AudioElement
	| VideoElement
	| ImageElement
	| TextElement
	| StickerElement
	| GraphicElement
	| EffectElement;

export type ElementType = TimelineElement["type"];

function elementTypes<T extends ElementType[]>(...types: T): T {
	return types;
}

export const MASKABLE_ELEMENT_TYPES = elementTypes("video", "image", "graphic");

export type MaskableElement = Extract<
	TimelineElement,
	{ type: (typeof MASKABLE_ELEMENT_TYPES)[number] }
>;

export const RETIMABLE_ELEMENT_TYPES = elementTypes("video", "audio");

export type RetimableElement = Extract<
	TimelineElement,
	{ type: (typeof RETIMABLE_ELEMENT_TYPES)[number] }
>;

export const VISUAL_ELEMENT_TYPES = elementTypes(
	"video",
	"image",
	"text",
	"sticker",
	"graphic",
);

export type VisualElement = Extract<
	TimelineElement,
	{ type: (typeof VISUAL_ELEMENT_TYPES)[number] }
>;

export type CreateUploadAudioElement = Omit<UploadAudioElement, "id">;
export type CreateLibraryAudioElement = Omit<LibraryAudioElement, "id">;
export type CreateAudioElement =
	| CreateUploadAudioElement
	| CreateLibraryAudioElement;
export type CreateVideoElement = Omit<VideoElement, "id">;
export type CreateImageElement = Omit<ImageElement, "id">;
export type CreateTextElement = Omit<TextElement, "id">;
export type CreateStickerElement = Omit<StickerElement, "id">;
export type CreateGraphicElement = Omit<GraphicElement, "id">;
export type CreateEffectElement = Omit<EffectElement, "id">;
export type CreateTimelineElement =
	| CreateAudioElement
	| CreateVideoElement
	| CreateImageElement
	| CreateTextElement
	| CreateStickerElement
	| CreateGraphicElement
	| CreateEffectElement;

export interface ElementDragState {
	isDragging: boolean;
	elementId: string | null;
	dragElementIds: string[];
	dragTimeOffsets: Record<string, MediaTime>;
	trackId: string | null;
	startMouseX: number;
	startMouseY: number;
	startElementTime: MediaTime;
	clickOffsetTime: MediaTime;
	currentTime: MediaTime;
	currentMouseY: number;
}

export type ElementDragView =
	| { readonly kind: "idle" }
	| {
			readonly kind: "dragging";
			readonly anchorElementId: string;
			readonly trackId: string;
			readonly memberTimeOffsets: ReadonlyMap<string, MediaTime>;
			readonly startMouseX: number;
			readonly startMouseY: number;
			readonly startElementTime: MediaTime;
			readonly clickOffsetTime: MediaTime;
			readonly currentTime: MediaTime;
			readonly currentMouseX: number;
			readonly currentMouseY: number;
			readonly dropTarget: DropTarget | null;
	  };

export interface DropTarget {
	trackIndex: number;
	isNewTrack: boolean;
	insertPosition: "above" | "below" | null;
	xPosition: MediaTime;
	targetElement: { elementId: string; trackId: string } | null;
	/** The clip goes in between others on the main track; this is the cut. */
	insertAt?: MediaTime;
}

export interface ComputeDropTargetParams {
	elementType: ElementType;
	mouseX: number;
	mouseY: number;
	tracks: SceneTracks;
	playheadTime: MediaTime;
	isExternalDrop: boolean;
	elementDuration: MediaTime;
	pixelsPerSecond: number;
	zoomLevel: number;
	verticalDragDirection?: "up" | "down" | null;
	startTimeOverride?: MediaTime;
	excludeElementId?: string;
	targetElementTypes?: string[];
}

export interface ClipboardItem {
	trackId: string;
	trackType: TrackType;
	element: CreateTimelineElement;
}
