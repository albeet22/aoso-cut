// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Translates the interface in place: text nodes and a few attributes whose
 * English text is in the dictionary are shown in Arabic. The original text is
 * remembered so switching back to English restores it exactly. User content
 * (inputs, editable text, the canvas) is never touched.
 */
import { AR, AR_PATTERNS } from "./ar";

const ATTRIBUTES = ["title", "aria-label", "placeholder"] as const;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE", "CANVAS", "SVG"]);

const originalText = new WeakMap<Text, string>();
const shownText = new WeakMap<Text, string>();
const originalAttrs = new WeakMap<Element, Map<string, string>>();

/** Arabic for an English UI string, or null. Exported for tests. */
export function translateString(english: string): string | null {
	const trimmed = english.replace(/\s+/g, " ").trim();
	if (!trimmed) return null;
	const direct = AR[trimmed];
	if (direct) return english.replace(english.trim(), direct);
	for (const [pattern, replacement] of AR_PATTERNS) {
		if (pattern.test(trimmed)) {
			// Captured words that are UI names (a layout, an effect) are translated too.
			const inner = trimmed.replace(pattern, (...match) => {
				const groups = match.slice(1, -2) as (string | undefined)[];
				return replacement.replace(/\$(\d)/g, (_, n: string) => {
					const value = groups[Number(n) - 1] ?? "";
					return AR[value] ?? value;
				});
			});
			return english.replace(english.trim(), inner);
		}
	}
	return null;
}

function isSkipped(node: Node): boolean {
	for (let el = node.parentElement; el; el = el.parentElement) {
		if (SKIP_TAGS.has(el.tagName.toUpperCase())) return true;
		if (el.isContentEditable || el.hasAttribute("data-no-translate")) return true;
	}
	return false;
}

function translateTextNode(node: Text, toArabic: boolean): void {
	const value = node.nodeValue ?? "";
	if (!toArabic) {
		const original = originalText.get(node);
		if (original !== undefined && shownText.get(node) === value) node.nodeValue = original;
		originalText.delete(node);
		shownText.delete(node);
		return;
	}
	if (shownText.get(node) === value) return;
	const translated = translateString(value);
	if (translated === null || translated === value) return;
	if (isSkipped(node)) return;
	originalText.set(node, value);
	shownText.set(node, translated);
	node.nodeValue = translated;
}

function translateAttributes(el: Element, toArabic: boolean): void {
	let originals = originalAttrs.get(el);
	for (const attr of ATTRIBUTES) {
		const value = el.getAttribute(attr);
		if (value === null) continue;
		if (!toArabic) {
			const original = originals?.get(attr);
			if (original !== undefined) el.setAttribute(attr, original);
			continue;
		}
		const translated = translateString(value);
		if (translated === null || translated === value) continue;
		if (!originals) {
			originals = new Map();
			originalAttrs.set(el, originals);
		}
		originals.set(attr, value);
		el.setAttribute(attr, translated);
	}
	if (!toArabic) originalAttrs.delete(el);
}

function walk(root: Node, toArabic: boolean): void {
	if (root.nodeType === Node.TEXT_NODE) {
		translateTextNode(root as Text, toArabic);
		return;
	}
	if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
	if (root.nodeType === Node.ELEMENT_NODE) {
		const el = root as Element;
		if (SKIP_TAGS.has(el.tagName.toUpperCase()) && el.tagName.toUpperCase() !== "SVG") return;
		translateAttributes(el, toArabic);
	}
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node.nodeType === Node.TEXT_NODE) translateTextNode(node as Text, toArabic);
		else translateAttributes(node as Element, toArabic);
	}
}

let observer: MutationObserver | null = null;
let pending = new Set<Node>();
let scheduled = false;

function flush(): void {
	scheduled = false;
	const nodes = pending;
	pending = new Set();
	for (const node of nodes) if (node.isConnected) walk(node, true);
}

/** Starts (or stops, with false) live translation of the whole page. */
export function setPageArabic(arabic: boolean): void {
	document.documentElement.lang = arabic ? "ar" : "en";
	document.documentElement.classList.toggle("lang-ar", arabic);
	if (!arabic) {
		observer?.disconnect();
		observer = null;
		walk(document.body, false);
		return;
	}
	walk(document.body, true);
	if (observer) return;
	observer = new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			if (mutation.type === "characterData") pending.add(mutation.target);
			else if (mutation.type === "attributes") pending.add(mutation.target);
			else for (const node of mutation.addedNodes) pending.add(node);
		}
		if (!scheduled) {
			scheduled = true;
			// Before the next paint, so English never flashes on screen.
			queueMicrotask(flush);
		}
	});
	observer.observe(document.body, {
		subtree: true,
		childList: true,
		characterData: true,
		attributes: true,
		attributeFilter: [...ATTRIBUTES],
	});
}
