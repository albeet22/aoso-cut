import type { ElementWithBounds } from "./element-bounds";
import type { ElementRef } from "@/timeline/types";

function pointInRotatedRect({
	px,
	py,
	cx,
	cy,
	width,
	height,
	rotation,
}: {
	px: number;
	py: number;
	cx: number;
	cy: number;
	width: number;
	height: number;
	rotation: number;
}): boolean {
	const angleRad = (rotation * Math.PI) / 180;
	const cos = Math.cos(-angleRad);
	const sin = Math.sin(-angleRad);
	const dx = px - cx;
	const dy = py - cy;
	const localX = dx * cos - dy * sin;
	const localY = dx * sin + dy * cos;
	const halfW = Math.abs(width) / 2;
	const halfH = Math.abs(height) / 2;
	return (
		localX >= -halfW && localX <= halfW && localY >= -halfH && localY <= halfH
	);
}

/** Inside when it is on the same side of every edge. */
function isInsideCorners(corners: NonNullable<ElementWithBounds["bounds"]["corners"]>, x: number, y: number): boolean {
	const sides = corners.map((from, i) => {
		const to = corners[(i + 1) % corners.length];
		return (to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x);
	});
	return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
}

export function getHitElements({
	canvasX,
	canvasY,
	elementsWithBounds,
}: {
	canvasX: number;
	canvasY: number;
	elementsWithBounds: ElementWithBounds[];
}): ElementWithBounds[] {
	const hits: ElementWithBounds[] = [];

	for (let i = elementsWithBounds.length - 1; i >= 0; i--) {
		const { bounds } = elementsWithBounds[i];
		if (
			bounds.corners
				? isInsideCorners(bounds.corners, canvasX, canvasY)
				: pointInRotatedRect({
				px: canvasX,
				py: canvasY,
				cx: bounds.cx,
				cy: bounds.cy,
				width: bounds.width,
				height: bounds.height,
				rotation: bounds.rotation,
			})
		) {
			hits.push(elementsWithBounds[i]);
		}
	}

	return hits;
}

export function hitTest({
	canvasX,
	canvasY,
	elementsWithBounds,
}: {
	canvasX: number;
	canvasY: number;
	elementsWithBounds: ElementWithBounds[];
}): ElementWithBounds | null {
	return (
		getHitElements({
			canvasX,
			canvasY,
			elementsWithBounds,
		})[0] ?? null
	);
}

export function resolvePreferredHit({
	hits,
	preferredElements,
}: {
	hits: ElementWithBounds[];
	preferredElements: ElementRef[];
}): ElementWithBounds | null {
	if (preferredElements.length === 0) return null;

	return (
		hits.find((hit) =>
			preferredElements.some(
				(preferredElement) =>
					preferredElement.trackId === hit.trackId &&
					preferredElement.elementId === hit.elementId,
			),
		) ?? null
	);
}
