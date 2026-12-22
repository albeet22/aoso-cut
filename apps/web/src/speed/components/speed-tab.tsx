import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/ui";
import { freezeFrame, toggleReverse } from "@/speed/actions";
import { SpeedCurveSection } from "./speed-curve";
import { useEditor } from "@/editor/use-editor";
import { NumberField } from "@/components/ui/number-field";
import { Switch } from "@/components/ui/switch";
import { HugeiconsIcon } from "@hugeicons/react";
import { DashboardSpeed02Icon } from "@hugeicons/core-free-icons";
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
	SectionField,
	SectionFields,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { usePropertyDraft } from "@/components/editor/panels/properties/hooks/use-property-draft";
import {
	formatNumberForDisplay,
	getFractionDigitsForStep,
	snapToStep,
} from "@/utils/math";

const SPEED_STEP = 0.01;
const SPEED_FRACTION_DIGITS = getFractionDigitsForStep({ step: SPEED_STEP });

function rateToDisplay({ rate }: { rate: number }): string {
	return formatNumberForDisplay({
		value: rate,
		fractionDigits: SPEED_FRACTION_DIGITS,
	});
}

function parseSpeedInput({ input }: { input: string }): number | null {
	const parsed = parseFloat(input);
	if (Number.isNaN(parsed)) return null;
	return clampRetimeRate({
		rate: snapToStep({ value: parsed, step: SPEED_STEP }),
	});
}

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
	const pendingRateRef = useRef(rate);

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

	const speedDraft = usePropertyDraft({
		displayValue: rateToDisplay({ rate }),
		parse: (input) => parseSpeedInput({ input }),
		onPreview: (nextRate) => {
			pendingRateRef.current = nextRate;
			editor.timeline.previewElements({
				updates: [
					{
						trackId,
						elementId: element.id,
						updates: {
							retime: buildRetime({ rate: nextRate, maintainPitch }),
						},
					},
				],
			});
		},
		onCommit: () => {
			commitRetime({ rate: pendingRateRef.current, maintainPitch });
		},
	});

	return (
		<Section collapsible sectionKey={`${element.id}:speed`}>
			<SectionHeader>
				<SectionTitle>Speed</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<SectionFields>
					<SectionField label="Speed">
						<NumberField
							icon={<HugeiconsIcon icon={DashboardSpeed02Icon} />}
							value={speedDraft.displayValue}
							suffix="x"
							scrubRanges={[
								{ from: 0.01, to: 1, pixelsPerUnit: 160 },
								{ from: 1, to: 5, pixelsPerUnit: 48 },
								{ from: 5, to: 10, pixelsPerUnit: 24 },
							]}
							scrubClamp={{ min: MIN_RETIME_RATE, max: MAX_RETIME_RATE }}
							onFocus={() => {
								pendingRateRef.current = rate;
								speedDraft.onFocus();
							}}
							onChange={speedDraft.onChange}
							onBlur={speedDraft.onBlur}
							onScrub={speedDraft.scrubTo}
							onScrubEnd={speedDraft.commitScrub}
							onReset={() =>
								commitRetime({ rate: DEFAULT_RETIME_RATE, maintainPitch })
							}
							isDefault={rate === DEFAULT_RETIME_RATE}
						/>
					</SectionField>
					<div className="flex items-center justify-between">
						<span className="text-sm">Change pitch</span>
						<Switch
							checked={!maintainPitch}
							disabled={!isPitchPreserveAvailable}
							onCheckedChange={(checked) =>
								commitRetime({ rate, maintainPitch: !checked })
							}
						/>
					</div>
					{element.type === "video" && (element.retime?.curve || rate < 1) && (
						<div className="flex items-center justify-between gap-2">
							<span className="flex flex-col">
								<span className="text-sm">Smooth slow motion</span>
								<span className="text-muted-foreground text-xs">Blends neighbouring frames so slowed video glides</span>
							</span>
							<Switch
								checked={element.retime?.smooth !== false}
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
					<SpeedPresets
						rate={element.retime?.curve ? Number.NaN : rate}
						onPick={(nextRate) => commitRetime({ rate: nextRate, maintainPitch })}
					/>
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
		<div className="grid grid-cols-5 gap-1.5">
			{SPEED_PRESETS.map((preset) => {
				const active = Math.abs(rate - preset) < 1e-3;
				return (
					<button
						key={preset}
						type="button"
						onClick={() => onPick(preset)}
						aria-pressed={active}
						className={cn(
							"rounded-md border px-1 py-1 text-xs transition-colors",
							active
								? "border-transparent bg-foreground text-background font-medium"
								: "hover:bg-accent border-border",
						)}
					>
						{preset}x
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
