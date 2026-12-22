"use client";

import { type ReactNode, useState } from "react";
import type { ParamDefinition, ParamValue } from "@/params";
import { SectionField } from "@/components/section";
import { Switch } from "@/components/ui/switch";
import { ColorPicker } from "@/components/ui/color-picker";
import { FontPicker } from "@/components/ui/font-picker";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { KeyframeToggle } from "./keyframe-toggle";
import { NumberRow, SettingRow } from "./number-row";
import { Textarea } from "@/components/ui/textarea";

/** One setting, drawn the way its kind asks for. */
export function PropertyParamField({
	param,
	label = param.label,
	value,
	onPreview,
	onCommit,
	keyframe,
	ends,
}: {
	param: ParamDefinition;
	/** Another name, where the heading above already says half of it. */
	label?: string;
	value: ParamValue;
	onPreview: (value: ParamValue) => void;
	onCommit: () => void;
	keyframe?: {
		isActive: boolean;
		isDisabled: boolean;
		onToggle: () => void;
	};
	/** Other ends for a number's slider. */
	ends?: readonly [number, number];
}) {
	const before: ReactNode =
		keyframe && param.keyframable !== false ? (
			<KeyframeToggle
				isActive={keyframe.isActive}
				isDisabled={keyframe.isDisabled}
				title={`Keyframe: ${label}`}
				onToggle={keyframe.onToggle}
			/>
		) : undefined;
	const set = (next: ParamValue) => {
		onPreview(next);
		onCommit();
	};

	switch (param.type) {
		case "number":
			return (
				<NumberRow
					param={param}
					label={label}
					value={typeof value === "number" ? value : Number(value)}
					onPreview={onPreview}
					onCommit={onCommit}
					before={before}
					ends={ends}
				/>
			);
		case "boolean":
			return (
				<SettingRow label={label} before={before} name={param.key}>
					<Switch checked={Boolean(value)} aria-label={label} onCheckedChange={set} />
				</SettingRow>
			);
		case "select":
			return (
				<SettingRow label={label} before={before} name={param.key}>
					<Select value={String(value)} onValueChange={set}>
						<SelectTrigger className="w-28 shrink-0" aria-label={label}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{param.options.map((option) => (
								<SelectItem key={option.value} value={option.value}>
									{option.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</SettingRow>
			);
		case "color": {
			// The picker also reports a colour that was only looked at.
			const preview = (color: string) => {
				if (`#${color}`.toLowerCase() !== String(value).toLowerCase()) onPreview(`#${color}`);
			};
			return (
				<SettingRow label={label} before={before} name={param.key}>
					<ColorPicker
						className="w-28 flex-none"
						value={String(value).replace(/^#/, "").toUpperCase()}
						onChange={preview}
						onChangeEnd={(color) => {
							preview(color);
							onCommit();
						}}
					/>
				</SettingRow>
			);
		}
		case "text":
			return (
				<SectionField label={label} beforeLabel={before}>
					<DraftTextField value={String(value)} onPreview={onPreview} onCommit={onCommit} />
				</SectionField>
			);
		case "font":
			return (
				<SectionField label={label} beforeLabel={before}>
					<FontPicker
						key={String(value)}
						defaultValue={String(value)}
						className="h-9 w-full"
						onValueChange={set}
					/>
				</SectionField>
			);
	}
}

/**
 * Text typed here is only previewed until the field loses focus, and the
 * panel shows the saved element; keep what is being typed locally so every
 * key press stays in the box.
 */
function DraftTextField({
	value,
	onPreview,
	onCommit,
}: {
	value: string;
	onPreview: (value: string) => void;
	onCommit: () => void;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const change = (next: string) => {
		setDraft(next);
		onPreview(next);
	};
	const commit = () => {
		onCommit();
		setDraft(null);
	};
	return (
		<Textarea
			value={draft ?? value}
			onChange={(event) => change(event.currentTarget.value)}
			onBlur={commit}
			dir={(draft ?? value) ? "auto" : undefined}
		/>
	);
}
