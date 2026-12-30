// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Finger gestures on the timeline (phones and tablets). The timeline's
 * controllers listen for mouse events; this turns touches into them:
 *
 * - press and hold a clip, then drag: move it (a short buzz says "picked up")
 * - drag a clip's edge, the playhead or the ruler: trim or seek right away
 * - two fingers: zoom in and out
 * - anything else (one-finger swipe): the normal scroll
 *
 * Parts of the timeline mark themselves with data-touch="clip" | "handle" | "ruler".
 */

const HOLD_MS = 320;
const MOVE_CANCEL_PX = 10;

type Mode = { kind: "idle" } | { kind: "waiting"; timer: ReturnType<typeof setTimeout>; x: number; y: number; target: Element } | { kind: "dragging"; x: number; y: number } | { kind: "pinch"; distance: number };

function mouse(type: "mousedown" | "mousemove" | "mouseup", target: EventTarget, x: number, y: number) {
	target.dispatchEvent(
		new MouseEvent(type, {
			bubbles: true,
			cancelable: true,
			clientX: x,
			clientY: y,
			screenX: x,
			screenY: y,
			button: 0,
			buttons: type === "mouseup" ? 0 : 1,
			view: window,
		}),
	);
}

function distance(a: Touch, b: Touch): number {
	return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

/** Starts listening on the timeline; returns a function that stops. */
export function attachTimelineTouch(container: HTMLElement): () => void {
	let mode: Mode = { kind: "idle" };

	const startDrag = (target: Element, x: number, y: number) => {
		mode = { kind: "dragging", x, y };
		mouse("mousedown", target, x, y);
	};
	const endDrag = () => {
		if (mode.kind === "dragging") mouse("mouseup", document, mode.x, mode.y);
		if (mode.kind === "waiting") clearTimeout(mode.timer);
		mode = { kind: "idle" };
	};

	const onStart = (event: TouchEvent) => {
		if (event.touches.length === 2) {
			endDrag();
			mode = { kind: "pinch", distance: distance(event.touches[0], event.touches[1]) };
			if (event.cancelable) event.preventDefault();
			return;
		}
		if (event.touches.length !== 1) return;
		const touch = event.touches[0];
		const target = document.elementFromPoint(touch.clientX, touch.clientY);
		const part = target?.closest("[data-touch]");
		if (!part) return;
		const kind = part.getAttribute("data-touch");
		if (kind === "handle" || kind === "ruler") {
			// Edges, playhead and ruler react at once.
			if (event.cancelable) event.preventDefault();
			startDrag(part, touch.clientX, touch.clientY);
			return;
		}
		if (kind === "clip") {
			const timer = setTimeout(() => {
				if (mode.kind !== "waiting") return;
				navigator.vibrate?.(15);
				startDrag(mode.target, mode.x, mode.y);
			}, HOLD_MS);
			mode = { kind: "waiting", timer, x: touch.clientX, y: touch.clientY, target: part };
		}
	};

	const onMove = (event: TouchEvent) => {
		if (mode.kind === "pinch" && event.touches.length === 2) {
			if (event.cancelable) event.preventDefault();
			const now = distance(event.touches[0], event.touches[1]);
			const ratio = now / Math.max(1, mode.distance);
			if (Math.abs(Math.log(ratio)) < 0.02) return;
			mode = { kind: "pinch", distance: now };
			// The timeline zooms on Ctrl + wheel: zoom factor = exp(-delta / 300).
			const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
			const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
			container.dispatchEvent(
				new WheelEvent("wheel", { deltaY: -300 * Math.log(ratio), ctrlKey: true, clientX: midX, clientY: midY, bubbles: true, cancelable: true }),
			);
			return;
		}
		const touch = event.touches[0];
		if (!touch) return;
		if (mode.kind === "waiting") {
			// Moving before the hold time means the finger is scrolling.
			if (Math.hypot(touch.clientX - mode.x, touch.clientY - mode.y) > MOVE_CANCEL_PX) {
				clearTimeout(mode.timer);
				mode = { kind: "idle" };
			}
			return;
		}
		if (mode.kind === "dragging") {
			if (event.cancelable) event.preventDefault();
			mode = { kind: "dragging", x: touch.clientX, y: touch.clientY };
			mouse("mousemove", document, touch.clientX, touch.clientY);
		}
	};

	const onEnd = (event: TouchEvent) => {
		if (mode.kind === "pinch") {
			if (event.touches.length < 2) mode = { kind: "idle" };
			return;
		}
		if (mode.kind === "dragging") event.preventDefault();
		endDrag();
	};

	container.addEventListener("touchstart", onStart, { passive: false });
	container.addEventListener("touchmove", onMove, { passive: false });
	container.addEventListener("touchend", onEnd, { passive: false });
	container.addEventListener("touchcancel", onEnd, { passive: false });
	return () => {
		endDrag();
		container.removeEventListener("touchstart", onStart);
		container.removeEventListener("touchmove", onMove);
		container.removeEventListener("touchend", onEnd);
		container.removeEventListener("touchcancel", onEnd);
	};
}
