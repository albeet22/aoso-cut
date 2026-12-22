import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/ui";
import { freezeFrame, toggleReverse } from "@/speed/actions";
import { SpeedCurveSection } from "./speed-curve";
import { useEditor } from "@/editor/use-editor";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NumberRow, SettingRow } from "@/components/editor/panels/properties/components/number-row";
import type { NumberParamDefinition } from "@/params";
import { buildConstantRetime } from "@/retime";
import {
	DEFAULT_RETIME_RATE,
	MIN_RETIME_RATE,
	MAX_RETIME_RATE,
	clampRetimeRate,
	canMaintainPitch,
} from "@/retime/rate";
import type { AudioElement, VideoElement } from "@/timeline";
import {
	Section,
	SectionContent,
	SectionFields,
} from "@/components/section";

const SPEED: NumberParamDefinition = {
	key: "speed",
	label: "Speed",
	type: "number",
	default: DEFAULT_RETIME_RATE,
	min: MIN_RETIME_RATE,
	max: MAX_RETIME_RATE,
	step: 0.01,
	look: { unit: "×", slider: [0.1, MAX_RETIME_RATE], ratio: true },
};

function buildRetime({
	rate,
	maintainPitch,
}: {
	rate: number;
	maintainPitch: boolean;
}) {
	if (rate === DEFAULT_RETIME_RATE && !maintainPitch) return undefined;
	return buildConstantRetime({ rate, maintainPitch });
}

export function SpeedTab({
	element,
	trackId,
}: {
	element: AudioElement | VideoElement;
	trackId: string;
}) {
	const editor = useEditor();
	const rate = clampRetimeRate({
		rate: element.retime?.rate ?? DEFAULT_RETIME_RATE,
	});
	const isPitchPreserveAvailable = canMaintainPitch({ rate });
	const maintainPitch = element.retime?.maintainPitch ?? false;
	// The clip changes its length when the slider is let go of, not all the way there.
	const wantedRate = useRef<number | null>(null);
	const [shownRate, setShownRate] = useState<number | null>(null);

	const commitRetime = ({
		rate: nextRate,
		maintainPitch: nextMaintainPitch,
	}: {
		rate: number;
		maintainPitch: boolean;
	}) => {
		const next = buildRetime({ rate: nextRate, maintainPitch: nextMaintainPitch });
		editor.timeline.updateElementRetime({
			trackId,
			elementId: element.id,
			retime: next && element.retime?.smooth === false ? { ...next, smooth: false } : next,
		});
	};

	return (
		<Section sectionKey={`${element.id}:speed`}>
			<SectionContent className="pt-4">
				<SectionFields>
					<NumberRow
						param={SPEED}
						value={shownRate ?? rate}
						onPreview={(next) => {
							wantedRate.current = clampRetimeRate({ rate: next });
							setShownRate(wantedRate.current);
						}}
						onCommit={() => {
							if (wantedRate.current !== null && wantedRate.current !== rate) {
								commitRetime({ rate: wantedRate.current, maintainPitch });
							}
							wantedRate.current = null;
							setShownRate(null);
						}}
					/>
					<SpeedPresets
						rate={element.retime?.curve ? Number.NaN : rate}
						onPick={(nextRate) => commitRetime({ rate: nextRate, maintainPitch })}
					/>
					<SettingRow label="Change pitch">
						<Switch
							checked={!maintainPitch}
							aria-label="Change pitch"
							disabled={!isPitchPreserveAvailable}
							onCheckedChange={(checked) =>
								commitRetime({ rate, maintainPitch: !checked })
							}
						/>
					</SettingRow>
					{element.type === "video" && (element.retime?.curve || rate < 1) && (
						<div className="flex items-center justify-between gap-2">
							<span className="flex flex-col">
								<Label className="leading-5">Smooth slow motion</Label>
								<span className="text-muted-foreground text-xs">Blends neighbouring frames so slowed video glides</span>
							</span>
							<Switch
								checked={element.retime?.smooth !== false}
								aria-label="Smooth slow motion"
								onCheckedChange={(checked) =>
									element.retime &&
									editor.timeline.updateElementRetime({
										trackId,
										elementId: element.id,
										retime: { ...element.retime, smooth: checked },
									})
								}
							/>
						</div>
					)}
					<SpeedCurveSection element={element} trackId={trackId} />
					{element.type === "video" && (
						<VideoTimeTools element={element} trackId={trackId} />
					)}
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10];

function SpeedPresets({
	rate,
	onPick,
}: {
	rate: number;
	onPick: (rate: number) => void;
}) {
	return (
		<div className="grid grid-cols-5 gap-1.5" dir="ltr">
			{SPEED_PRESETS.map((preset) => {
				const active = Math.abs(rate - preset) < 1e-3;
				return (
					<button
						key={preset}
						type="button"
						onClick={() => onPick(preset)}
						aria-pressed={active}
						className={cn(
							"rounded-md px-1 py-1.5 text-xs tabular-nums",
							active ? "bg-foreground text-background font-medium" : "bg-accent hover:bg-muted",
						)}
					>
						{`${preset}×`}
					</button>
				);
			})}
		</div>
	);
}

function VideoTimeTools({
	element,
	trackId,
}: {
	element: VideoElement;
	trackId: string;
}) {
	const editor = useEditor();
	const [busy, setBusy] = useState<"reverse" | "freeze" | null>(null);
	const isReversed = Boolean(element.reversedFrom);

	const run = async (kind: "reverse" | "freeze") => {
		setBusy(kind);
		try {
			if (kind === "reverse") {
				await toggleReverse({ editor, trackId, element });
			} else {
				await freezeFrame({ editor, trackId, element });
			}
		} finally {
			setBusy(null);
		}
	};

	return (
		<div className="grid grid-cols-2 gap-2">
			<Button
				variant={isReversed ? "default" : "outline"}
				size="sm"
				disabled={busy !== null}
				onClick={() => run("reverse")}
			>
				{busy === "reverse" ? "Reversing…" : isReversed ? "Reversed" : "Reverse"}
			</Button>
			<Button
				variant="outline"
				size="sm"
				disabled={busy !== null}
				onClick={() => run("freeze")}
			>
				{busy === "freeze" ? "Freezing…" : "Freeze frame"}
			</Button>
		</div>
	);
}
