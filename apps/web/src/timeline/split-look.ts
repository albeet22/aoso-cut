// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * What each half of a cut clip keeps. The start of a clip (its transition, In
 * animation, fade in, letters flying in) belongs to the first half only, and
 * its end (Out animation, fade out) to the second half only — otherwise the
 * animation plays again at every cut.
 */
import { isLoopStyle } from "@/text/letters";
import type { TimelineElement } from "@/timeline/types";

const FADE_IN = "audio.fadeIn";
const FADE_OUT = "audio.fadeOut";

function withoutFade<T extends TimelineElement>(element: T, key: string): T {
	const value = element.params?.[key];
	if (typeof value !== "number" || value === 0) return element;
	return { ...element, params: { ...element.params, [key]: 0 } };
}

function withoutMotionSide<T extends TimelineElement>(element: T, side: "in" | "out"): T {
	if (!element.motion?.[side]) return element;
	const rest = { ...element.motion };
	delete rest[side];
	return { ...element, motion: rest.in || rest.out || rest.loop ? rest : undefined };
}

/** The clip no longer begins here: what plays at its start goes. */
export function withoutStartLook<T extends TimelineElement>(element: T): T {
	let next = withoutFade(withoutMotionSide(element, "in"), FADE_IN);
	if (next.transitionIn) next = { ...next, transitionIn: undefined };
	if (next.type !== "text") return next;
	// Letters that fly in or are typed out have already arrived. A karaoke
	// sweep and looping letters go on.
	const { letterAnim, textReveal } = next;
	return {
		...next,
		...(letterAnim &&
			!isLoopStyle(letterAnim.style) && {
				letterAnim: letterAnim.out ? { ...letterAnim, noIn: true } : undefined,
			}),
		...(textReveal && textReveal.type !== "karaoke" && { textReveal: undefined }),
	};
}

/** The clip no longer ends here: what plays at its end goes. */
export function withoutEndLook<T extends TimelineElement>(element: T): T {
	let next = withoutFade(withoutMotionSide(element, "out"), FADE_OUT);
	if (next.type === "text" && next.letterAnim?.out) {
		next = { ...next, letterAnim: { ...next.letterAnim, out: false } };
	}
	return next;
}

/** Gives `element` the start of `from` back (a piece that is again the first one). */
export function withStartLookOf<T extends TimelineElement>(element: T, from: T): T {
	return {
		...element,
		transitionIn: from.transitionIn,
		motion: from.motion?.in ? { ...element.motion, in: from.motion.in } : element.motion,
		params: withFade(element, from, FADE_IN),
		...(from.type === "text" && { letterAnim: from.letterAnim, textReveal: from.textReveal }),
	};
}

/** Gives `element` the end of `from` back (a piece that is again the last one). */
export function withEndLookOf<T extends TimelineElement>(element: T, from: T): T {
	return {
		...element,
		motion: from.motion?.out ? { ...element.motion, out: from.motion.out } : element.motion,
		params: withFade(element, from, FADE_OUT),
		...(element.type === "text" &&
			from.type === "text" &&
			from.letterAnim?.out && { letterAnim: { ...from.letterAnim, noIn: element.letterAnim?.noIn } }),
	};
}

function withFade<T extends TimelineElement>(element: T, from: T, key: string): T["params"] {
	const value = from.params?.[key];
	return typeof value === "number" ? { ...element.params, [key]: value } : element.params;
}
