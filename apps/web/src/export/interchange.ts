// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Timeline files for other editors: FCPXML (Final Cut Pro, DaVinci Resolve,
 * Premiere via import) and CMX 3600 EDL. Only the cuts travel: which part of
 * which file plays when. Effects, text and speed changes stay in AOSO CUT.
 */
import type { SceneTracks, TimelineElement } from "@/timeline";
import { isRetimableElement } from "@/timeline";
import { getSourceSpanAtClipTime } from "@/retime";

export interface InterchangeAsset {
	id: string;
	name: string;
	type: "video" | "image" | "audio";
	duration?: number;
	width?: number;
	height?: number;
	hasAudio?: boolean;
}

export interface InterchangeSettings {
	title: string;
	fps: { numerator: number; denominator: number };
	width: number;
	height: number;
	/** Ticks per second of the timeline clock. */
	ticksPerSecond: number;
}

interface Cut {
	asset: InterchangeAsset;
	/** Frames. */
	record: number;
	length: number;
	source: number;
	name: string;
	/** Source frames shown (differs from length when the speed changed). */
	sourceLength: number;
	muted?: boolean;
}

function frames(ticks: number, s: InterchangeSettings): number {
	return Math.round(((ticks / s.ticksPerSecond) * s.fps.numerator) / s.fps.denominator);
}

function cutsOf(
	elements: TimelineElement[],
	assets: Map<string, InterchangeAsset>,
	s: InterchangeSettings,
): Cut[] {
	const cuts: Cut[] = [];
	for (const element of [...elements].sort((a, b) => a.startTime - b.startTime)) {
		const mediaId = (element as { mediaId?: string }).mediaId;
		const asset = mediaId ? assets.get(mediaId) : undefined;
		if (!asset) continue;
		const retime = isRetimableElement(element) ? element.retime : undefined;
		const span = getSourceSpanAtClipTime({ clipTime: element.duration, retime });
		const length = frames(element.duration, s);
		if (length <= 0) continue;
		cuts.push({
			asset,
			record: frames(element.startTime, s),
			length,
			source: asset.type === "image" ? 0 : frames(element.trimStart, s),
			sourceLength: asset.type === "image" ? length : Math.max(1, frames(span, s)),
			name: element.name || asset.name,
			muted: (element.params as Record<string, unknown>)?.muted === true,
		});
	}
	return cuts;
}

function escapeXml(text: string): string {
	return text.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] ?? c);
}

/** Whole frames as an FCPXML rational time. */
function rt(frameCount: number, s: InterchangeSettings): string {
	if (frameCount === 0) return "0s";
	return `${frameCount * s.fps.denominator}/${s.fps.numerator}s`;
}

function fileUrl(name: string): string {
	return `file:///${encodeURIComponent(name).replace(/%2F/g, "/")}`;
}

export function buildFcpxml(tracks: SceneTracks, assetList: InterchangeAsset[], s: InterchangeSettings): string {
	const assets = new Map(assetList.map((a) => [a.id, a]));
	const main = cutsOf(tracks.main.elements as TimelineElement[], assets, s);
	const overlays = tracks.overlay
		.filter((t) => t.type === "video")
		.map((t) => cutsOf(t.elements as TimelineElement[], assets, s));
	const audios = tracks.audio.map((t) => cutsOf(t.elements as TimelineElement[], assets, s));
	const all = [main, ...overlays, ...audios].flat();
	const end = all.reduce((e, c) => Math.max(e, c.record + c.length), 0);

	const used = [...new Map(all.map((c) => [c.asset.id, c.asset])).values()];
	const assetIds = new Map(used.map((a, i) => [a.id, `r${i + 2}`]));
	const frameDuration = `${s.fps.denominator}/${s.fps.numerator}s`;
	const resources = [
		`<format id="r1" frameDuration="${frameDuration}" width="${s.width}" height="${s.height}"/>`,
		...used.map((a) => {
			const hasVideo = a.type !== "audio";
			const hasAudio = a.type === "audio" || (a.type === "video" && a.hasAudio !== false);
			const duration = a.type === "image" ? "0s" : rt(Math.round(((a.duration ?? 0) * s.fps.numerator) / s.fps.denominator), s);
			return `<asset id="${assetIds.get(a.id)}" name="${escapeXml(a.name)}" start="0s" duration="${duration}" hasVideo="${hasVideo ? 1 : 0}" hasAudio="${hasAudio ? 1 : 0}"${hasVideo ? ' format="r1"' : ""}><media-rep kind="original-media" src="${escapeXml(fileUrl(a.name))}"/></asset>`;
		}),
	];

	const clip = (c: Cut, offset: number, lane?: number, children = "") => {
		const laneAttr = lane !== undefined ? ` lane="${lane}"` : "";
		const speed =
			c.sourceLength !== c.length
				? `<timeMap><timept time="0s" value="${rt(c.source, s)}" interp="linear"/><timept time="${rt(c.length, s)}" value="${rt(c.source + c.sourceLength, s)}" interp="linear"/></timeMap>`
				: "";
		const mute = c.muted ? `<adjust-volume amount="-96dB"/>` : "";
		return `<asset-clip ref="${assetIds.get(c.asset.id)}"${laneAttr} name="${escapeXml(c.name)}" offset="${rt(offset, s)}" start="${rt(c.source, s)}" duration="${rt(c.length, s)}">${speed}${mute}${children}</asset-clip>`;
	};

	// The spine: main clips with gaps between them, covering the whole timeline.
	type Item = { start: number; length: number; cut?: Cut; children: string[] };
	const spine: Item[] = [];
	let at = 0;
	for (const c of main) {
		if (c.record < at) continue;
		if (c.record > at) spine.push({ start: at, length: c.record - at, children: [] });
		spine.push({ start: c.record, length: c.length, cut: c, children: [] });
		at = c.record + c.length;
	}
	if (end > at) spine.push({ start: at, length: end - at, children: [] });

	const attach = (c: Cut, lane: number) => {
		const parent = spine.find((p) => c.record >= p.start && c.record < p.start + p.length) ?? spine[spine.length - 1];
		if (!parent) return;
		// A connected clip's offset is on its parent's own (source) clock.
		const parentSource = parent.cut ? parent.cut.source : 0;
		parent.children.push(clip(c, parentSource + (c.record - parent.start), lane));
	};
	overlays.forEach((cuts, i) => {
		for (const c of cuts) attach(c, i + 1);
	});
	audios.forEach((cuts, i) => {
		for (const c of cuts) attach(c, -(i + 1));
	});

	const spineXml = spine
		.map((item) =>
			item.cut
				? clip(item.cut, item.start, undefined, item.children.join(""))
				: `<gap name="Gap" offset="${rt(item.start, s)}" start="0s" duration="${rt(item.length, s)}">${item.children.join("")}</gap>`,
		)
		.join("\n\t\t\t\t\t\t");

	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
	<resources>
		${resources.join("\n\t\t")}
	</resources>
	<library>
		<event name="${escapeXml(s.title)}">
			<project name="${escapeXml(s.title)}">
				<sequence format="r1" duration="${rt(end, s)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
					<spine>
						${spineXml}
					</spine>
				</sequence>
			</project>
		</event>
	</library>
</fcpxml>
`;
}

/** HH:MM:SS:FF, non-drop. */
export function edlTimecode(frameCount: number, fps: number): string {
	const base = Math.max(1, Math.round(fps));
	const f = frameCount % base;
	const totalSeconds = Math.floor(frameCount / base);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:${pad(totalSeconds % 60)}:${pad(f)}`;
}

function reelName(name: string): string {
	const base = name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_]/g, "").toUpperCase();
	return (base || "AX").slice(0, 8).padEnd(8, " ");
}

/** CMX 3600 EDL of the main track (picture with its sound) and the audio tracks. */
export function buildEdl(tracks: SceneTracks, assetList: InterchangeAsset[], s: InterchangeSettings): string {
	const assets = new Map(assetList.map((a) => [a.id, a]));
	const fps = s.fps.numerator / s.fps.denominator;
	const lines = [`TITLE: ${s.title.replace(/[\r\n]/g, " ").slice(0, 70)}`, "FCM: NON-DROP FRAME", ""];
	let event = 1;
	const add = (c: Cut, channel: string) => {
		const n = String(event++).padStart(3, "0");
		const srcIn = edlTimecode(c.source, fps);
		const srcOut = edlTimecode(c.source + c.sourceLength, fps);
		const recIn = edlTimecode(c.record, fps);
		const recOut = edlTimecode(c.record + c.length, fps);
		lines.push(`${n}  ${reelName(c.asset.name)} ${channel.padEnd(5, " ")} C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
		if (c.sourceLength !== c.length) {
			const speed = ((c.sourceLength / c.length) * fps).toFixed(1);
			lines.push(`M2   ${reelName(c.asset.name)}       ${speed.padStart(5, "0")}                ${srcIn}`);
		}
		lines.push(`* FROM CLIP NAME: ${c.asset.name}`, "");
	};
	for (const c of cutsOf(tracks.main.elements as TimelineElement[], assets, s)) {
		add(c, c.asset.type === "video" && c.asset.hasAudio !== false && !c.muted ? "AA/V" : "V");
	}
	tracks.audio.forEach((track, i) => {
		for (const c of cutsOf(track.elements as TimelineElement[], assets, s)) add(c, i === 0 ? "A" : "A2");
	});
	return `${lines.join("\r\n")}\r\n`;
}

/**
 * One copy of the timeline per track that makes sound, each with only that
 * track's clips (and no solo), for exporting stems.
 */
export function stemTracks(tracks: SceneTracks): Array<{ name: string; tracks: SceneTracks }> {
	const clear = <T extends { elements: unknown[] }>(t: T): T => ({ ...t, elements: [], solo: false });
	const empty: SceneTracks = {
		main: clear(tracks.main) as SceneTracks["main"],
		overlay: tracks.overlay.map((t) => clear(t)) as SceneTracks["overlay"],
		audio: tracks.audio.map((t) => clear(t)) as SceneTracks["audio"],
	};
	const result: Array<{ name: string; tracks: SceneTracks }> = [];
	const sounding = (t: { elements: unknown[]; muted?: boolean }) =>
		!t.muted && (t.elements as TimelineElement[]).some((e) => e.type === "video" || e.type === "audio");
	if (sounding(tracks.main)) {
		result.push({ name: tracks.main.name || "Main", tracks: { ...empty, main: { ...tracks.main, solo: false } } });
	}
	tracks.overlay.forEach((track, i) => {
		if (track.type !== "video" || !sounding(track)) return;
		const overlay = [...empty.overlay];
		overlay[i] = { ...track, solo: false } as (typeof overlay)[number];
		result.push({ name: track.name || `Video ${i + 2}`, tracks: { ...empty, overlay } });
	});
	tracks.audio.forEach((track, i) => {
		if (!sounding(track)) return;
		const audio = [...empty.audio];
		audio[i] = { ...track, solo: false };
		result.push({ name: track.name || `Audio ${i + 1}`, tracks: { ...empty, audio } });
	});
	return result;
}
