// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { type PointerEvent, useEffect, useRef } from "react";
import { getElementLocalTime } from "@/animation";
import { cancelInteraction } from "@/editor/cancel-interaction";
import { useEditor } from "@/editor/use-editor";
import { usePreviewViewport } from "@/preview/components/preview-viewport";
import { getVisibleElementsWithBounds, type ElementWithBounds } from "@/preview/element-bounds";
import { getHitElements, resolvePreferredHit } from "@/preview/hit-test";
import { type Fingers, pinch } from "@/preview/pinch";
import { movedOver } from "@/stage/matrix";
import { numberAt, valuesPatch } from "@/timeline/clip-values";
import { mediaTime } from "@/wasm";

type Point = { x: number; y: number };

/**
 * Two fingers on the picture size, turn and move the clip in hand, or the one
 * under them. Only the second finger's touch is kept from everything else: the
 * long press that opens the menu has to see them move.
 */
export function usePinch({ isOff, cancelDrag }: { isOff: boolean; cancelDrag: () => void }) {
	const editor = useEditor();
	const viewport = usePreviewViewport();
	const touches = useRef(new Map<number, Point>());
	const held = useRef<{ ids: [number, number]; from: Fingers; target: ElementWithBounds } | null>(null);
	/** Fingers that are still down after a pinch do nothing more. */
	const isSpent = useRef(false);

	const drop = (keep: boolean) => {
		if (!held.current) return;
		held.current = null;
		if (keep) editor.timeline.commitPreview();
		else editor.timeline.discardPreview();
	};
	const dropRef = useRef(drop);
	dropRef.current = drop;
	useEffect(() => () => dropRef.current(false), []);

	const place = (event: PointerEvent) => viewport.screenToCanvas({ clientX: event.clientX, clientY: event.clientY });

	const findTarget = (fingers: Fingers): ElementWithBounds | null => {
		const visible = getVisibleElementsWithBounds({
			tracks: editor.scenes.getActiveScene().tracks,
			currentTime: editor.playback.getCurrentTime(),
			canvasSize: editor.project.getActive().settings.canvasSize,
			mediaAssets: editor.media.getAssets(),
		});
		const selected = editor.selection.getSelectedElements();
		// The clip in hand, wherever the fingers are: a small one has no room for two.
		const inHand = selected.length === 1 ? resolvePreferredHit({ hits: visible, preferredElements: selected }) : null;
		if (inHand) return inHand;
		const [a, b] = fingers;
		return (
			getHitElements({ canvasX: (a.x + b.x) / 2, canvasY: (a.y + b.y) / 2, elementsWithBounds: visible })[0] ?? null
		);
	};

	return {
		onPointerDownCapture: (event: PointerEvent) => {
			if (isOff || event.pointerType !== "touch") return;
			const at = place(event);
			if (!at) return;
			if (touches.current.size === 0) isSpent.current = false;
			touches.current.set(event.pointerId, at);
			if (isSpent.current || held.current) {
				event.stopPropagation();
				return;
			}
			if (touches.current.size !== 2) return;
			event.stopPropagation();
			cancelInteraction();
			cancelDrag();
			isSpent.current = true;
			const [first, second] = [...touches.current.entries()];
			const from: Fingers = [first[1], second[1]];
			const target = findTarget(from);
			if (!target) return;
			// Wherever the fingers go from here, they belong to this pinch.
			for (const [id] of [first, second]) event.currentTarget.setPointerCapture(id);
			editor.selection.setSelectedElements({
				elements: [{ trackId: target.trackId, elementId: target.elementId }],
			});
			held.current = { ids: [first[0], second[0]], from, target };
		},
		onPointerMoveCapture: (event: PointerEvent) => {
			if (!touches.current.has(event.pointerId)) return;
			const at = place(event);
			if (at) touches.current.set(event.pointerId, at);
			const pinching = held.current;
			if (!pinching) return;
			const a = touches.current.get(pinching.ids[0]);
			const b = touches.current.get(pinching.ids[1]);
			if (!a || !b) return;
			const { trackId, elementId, element, bounds, ground } = pinching.target;
			const localTime = mediaTime({
				ticks: getElementLocalTime({
					timelineTime: editor.playback.getCurrentTime(),
					elementStartTime: element.startTime,
					elementDuration: element.duration,
				}),
			});
			const now = (name: string) => numberAt(element, `transform.${name}`, localTime);
			const { scale, rotate, move } = pinch({
				from: pinching.from,
				to: [a, b],
				center: { x: bounds.cx, y: bounds.cy },
				rotate: now("rotate"),
			});
			const to = movedOver(ground, { x: now("positionX"), y: now("positionY") }, move);
			editor.timeline.previewElements({
				updates: [
					{
						trackId,
						elementId,
						updates: valuesPatch({
							clip: element,
							values: {
								"transform.positionX": to.x,
								"transform.positionY": to.y,
								"transform.scaleX": now("scaleX") * scale,
								"transform.scaleY": now("scaleY") * scale,
								"transform.rotate": rotate,
							},
							localTime,
							isPlayheadInside: true,
						}),
					},
				],
			});
		},
		onPointerUpCapture: (event: PointerEvent) => lift(event, true),
		onPointerCancelCapture: (event: PointerEvent) => lift(event, false),
	};

	function lift(event: PointerEvent, keep: boolean) {
		if (!touches.current.delete(event.pointerId)) return;
		if (held.current?.ids.includes(event.pointerId)) drop(keep);
		if (touches.current.size === 0) isSpent.current = false;
	}
}
