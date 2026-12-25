// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueuedPreview } from "@/hooks/preview-queue";
import { useNearViewport } from "@/hooks/use-near-viewport";
import { toSections } from "@/library/families";
import { LibraryCard } from "@/library/components/library-card";
import { LibraryGrid } from "@/library/components/library-grid";
import { LibraryToolbar, NothingFound, useCategory } from "@/library/components/library-toolbar";
import { type PreviewFrames, usePreviewFrames } from "@/preview-art/frames";
import { makeMatcher } from "@/search/catalog";
import { type CameraClip, cameraPoseAt, lensOf } from "@/stage/camera";
import { drawStaged } from "@/stage/engine";
import { onScreen, multiply, placementOf, viewOf } from "@/stage/matrix";
import { CAMERA_MOVES, type CameraMove, cameraMove, MOVE_GROUPS } from "@/stage/moves";
import { TICKS_PER_SECOND } from "@/wasm";

const CARD = { width: 160, height: 90 };
const SECONDS = 3;
/** The moment a card shows while it stands still. */
const POSTER = 0.22;

/** The person's own picture with a smaller one in front of it, filmed by this camera. */
function drawMove(ctx: CanvasRenderingContext2D, move: CameraMove, part: number, frames: PreviewFrames) {
	const camera: CameraClip = {
		startTime: 0,
		duration: SECONDS * TICKS_PER_SECOND,
		...cameraMove({ move, duration: SECONDS * TICKS_PER_SECOND, frame: CARD }),
	};
	const pose = cameraPoseAt(camera, part * camera.duration, CARD);
	const view = viewOf(pose);
	const draw = (source: CanvasImageSource, scale: number, x: number, depth: number, isBack: boolean) => {
		const placement = placementOf({ scaleX: scale, scaleY: scale, rotate: 0, position: { x, y: 0 }, depth });
		drawStaged(ctx, CARD, {
			source,
			plane: CARD,
			flight: [onScreen({ placement: multiply(view, placement), frame: CARD, zoom: pose.zoom })],
			looks: 1,
			focus: lensOf(pose, CARD),
			edges: isBack ? "mirror" : undefined,
		});
	};
	ctx.clearRect(0, 0, CARD.width, CARD.height);
	draw(frames.a, 1.2, 0, 45, true);
	draw(frames.b, 0.42, 26, -40, false);
}

function MoveCard({ move, frames, onPick }: { move: CameraMove; frames: PreviewFrames | null; onPick: () => void }) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [isHovered, setIsHovered] = useState(false);
	const near = useNearViewport(canvasRef);
	useQueuedPreview({
		canvasRef,
		key: `camera:${move.id}:${frames?.key}`,
		enabled: near && !isHovered && frames !== null,
		draw: (canvas) => {
			const ctx = canvas.getContext("2d");
			if (ctx && frames) drawMove(ctx, move, POSTER, frames);
		},
	});
	useEffect(() => {
		const ctx = canvasRef.current?.getContext("2d");
		if (!ctx || !near || !isHovered || !frames) return;
		let raf = 0;
		const started = performance.now();
		const loop = (now: number) => {
			drawMove(ctx, move, ((now - started) / 1000 / SECONDS) % 1, frames);
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	}, [move, frames, isHovered, near]);
	return (
		<LibraryCard name={move.name} onPick={onPick} onHover={setIsHovered}>
			<canvas ref={canvasRef} width={CARD.width} height={CARD.height} className="aspect-video w-full rounded-sm bg-black" />
		</LibraryCard>
	);
}

/** Every camera move. */
export function MoveLibrary({
	query,
	onQuery,
	onPick,
}: {
	query: string;
	onQuery: (query: string) => void;
	onPick: (move: CameraMove) => void;
}) {
	const frames = usePreviewFrames();
	const searching = query.trim().length > 0;
	const [category, setCategory] = useCategory(searching);
	const sections = useMemo(() => {
		const matches = makeMatcher(query);
		return toSections(
			CAMERA_MOVES.filter((move) => matches(move.name, move.keywords, move.group)),
			MOVE_GROUPS,
			() => null,
		);
	}, [query]);

	return (
		<>
			<LibraryToolbar
				query={query}
				onQuery={onQuery}
				placeholder="Search camera moves"
				categories={MOVE_GROUPS}
				category={category}
				onCategory={setCategory}
			/>
			{sections
				.filter((section) => category === null || section.key === category)
				.map((section) => (
					<div key={section.key} className="flex flex-col gap-1.5">
						<p className="text-muted-foreground text-xs">{section.title}</p>
						<LibraryGrid items={section.items}>
							{(move) => <MoveCard move={move} frames={frames} onPick={() => onPick(move)} />}
						</LibraryGrid>
					</div>
				))}
			{sections.length === 0 && <NothingFound />}
		</>
	);
}
