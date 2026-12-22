// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useNearViewport } from "@/hooks/use-near-viewport";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useEditor } from "@/editor/use-editor";
import { insertTitle } from "@/titles/apply";
import { TITLE_GROUPS, TITLES, type TitleDefinition } from "@/titles/definitions";
import { titleFamily } from "@/library/families";
import { LibraryCard, type Stack } from "@/library/components/library-card";
import { LibraryGrid } from "@/library/components/library-grid";

const W = 192;
const H = 108;

function drawTitle(canvas: HTMLCanvasElement, title: TitleDefinition) {
	const dpr = window.devicePixelRatio || 1;
	canvas.width = W * dpr;
	canvas.height = H * dpr;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	ctx.scale(dpr, dpr);
	ctx.fillStyle = "#2f2f2d";
	ctx.fillRect(0, 0, W, H);
	// Zoom in on small titles (lower thirds) so the card shows them clearly.
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	for (const layer of title.layers) {
		const cx = W / 2 + layer.x * W;
		const cy = H / 2 + layer.y * H;
		const w = layer.kind === "box" ? layer.w * W : layer.content.length * ((layer.size * H) / 90) * 0.55;
		const h = layer.kind === "box" ? layer.h * H : (layer.size * H) / 90;
		minX = Math.min(minX, cx - w / 2);
		maxX = Math.max(maxX, cx + w / 2);
		minY = Math.min(minY, cy - h / 2);
		maxY = Math.max(maxY, cy + h / 2);
	}
	const zoom = Math.max(1, Math.min(2.4, (0.86 * W) / (maxX - minX), (0.8 * H) / (maxY - minY)));
	ctx.translate(W / 2, H / 2);
	ctx.scale(zoom, zoom);
	ctx.translate(-(minX + maxX) / 2, -(minY + maxY) / 2);
	// Show the moment when everything is on screen.
	for (const layer of [...title.layers.filter((l) => l.kind === "box"), ...title.layers.filter((l) => l.kind === "text")]) {
		const end = layer.start ?? 0;
		const lastStart = Math.max(...title.layers.map((l) => l.start ?? 0));
		if (layer.seconds !== undefined && end + layer.seconds <= lastStart) continue;
		const cx = W / 2 + layer.x * W;
		const cy = H / 2 + layer.y * H;
		if (layer.kind === "box") {
			const w = layer.w * W;
			const h = layer.h * H;
			ctx.fillStyle = layer.fill;
			ctx.beginPath();
			ctx.roundRect(cx - w / 2, cy - h / 2, w, h, Math.min((layer.radius ?? 0) / 10, h / 2));
			ctx.fill();
		} else {
			const px = (layer.size * H) / 90;
			ctx.font = `${layer.bold ? "bold " : ""}${px}px "${layer.font ?? "Inter"}", system-ui, sans-serif`;
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			// The page may be right-to-left; "@name" must still read left to right.
			ctx.direction = /[\u0600-\u06FF]/.test(layer.content) ? "rtl" : "ltr";
			ctx.shadowColor = layer.glow ?? (layer.shadow ? "rgba(0,0,0,0.6)" : "transparent");
			ctx.shadowBlur = layer.glow ? 6 : layer.shadow ? 3 : 0;
			if (layer.outline) {
				ctx.lineWidth = Math.max(1, (layer.outline.width * px) / 60);
				ctx.strokeStyle = layer.outline.color;
				ctx.strokeText(layer.content, cx, cy);
			}
			ctx.fillStyle = layer.color;
			ctx.fillText(layer.content, cx, cy);
			ctx.shadowBlur = 0;
			ctx.shadowColor = "transparent";
		}
	}
}

function TitleCard({
	title,
	onPick,
	busy,
	stack,
	label,
}: {
	title: TitleDefinition;
	onPick: () => void;
	busy: boolean;
	stack?: Stack;
	label?: string;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const near = useNearViewport(canvas);
	// Drawn through the shared queue; drawn again once web fonts arrive.
	const [fontsReady, setFontsReady] = useState(false);
	useEffect(() => {
		if (!near) return;
		let live = true;
		void document.fonts?.ready.then(() => live && setFontsReady(true));
		return () => {
			live = false;
		};
	}, [near]);
	useQueuedPreview({
		canvasRef: canvas,
		key: `title:${title.id}:${fontsReady ? 1 : 0}`,
		enabled: near,
		cacheable: fontsReady,
		draw: (el) => drawTitle(el, title),
	});
	return (
		<LibraryCard name={label ?? title.name} stack={stack} disabled={busy} onPick={onPick}>
			<canvas ref={canvas} className="block rounded-sm" style={{ width: "100%", aspectRatio: `${W} / ${H}` }} />
		</LibraryCard>
	);
}

/** "Tag, Red" among its own colours is just "Red". */
function colourOf(title: TitleDefinition): string | undefined {
	const [, colour] = title.name.split(", ");
	return colour;
}

/**
 * Lower thirds, intros and outros: tap to add at the playhead; every part
 * stays editable. `only` shows just these titles (a search), `group` one kind.
 */
export function TitlesView({ only, group: shown = null }: { only?: (title: TitleDefinition) => boolean; group?: string | null }) {
	const editor = useEditor();
	const [busy, setBusy] = useState(false);

	const pick = async (title: TitleDefinition) => {
		setBusy(true);
		try {
			await insertTitle(editor, title);
			toast.success(`${title.name} added`, { description: "Double-click a text on the preview to change it." });
		} catch (error) {
			toast.error("Couldn't add the title", { description: error instanceof Error ? error.message : undefined });
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex flex-col gap-4" data-titles-view>
			<p className="text-muted-foreground text-xs">
				Tap a title to add it at the playhead. It arrives as separate texts and shapes you can edit.
			</p>
			{TITLE_GROUPS.filter((group) => shown === null || group.key === shown).map((group) => {
				const items = TITLES.filter((t) => t.group === group.key && (!only || only(t)));
				if (items.length === 0) return null;
				return (
					<div key={group.key} className="flex flex-col gap-1.5">
						<p className="text-muted-foreground text-xs">{group.title}</p>
						<LibraryGrid items={items} familyOf={titleFamily} flat={only !== undefined} min={120}>
							{(title, stack) => (
								<TitleCard
									title={title}
									busy={busy}
									stack={stack}
									label={only ? undefined : colourOf(title)}
									onPick={() => void pick(title)}
								/>
							)}
						</LibraryGrid>
					</div>
				);
			})}
		</div>
	);
}
