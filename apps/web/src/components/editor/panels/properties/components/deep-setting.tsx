// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { resolveAnimationPathValueAtTime } from "@/animation";
import type { TimelineElement } from "@/timeline";
import { type DeepSetting as Setting, deepSetting } from "@/timeline/deep-settings";
import { useElementPreview } from "@/timeline/hooks/use-element-preview";
import { useElementPlayhead } from "../hooks/use-element-playhead";
import { useKeyframedParamProperty } from "../hooks/use-keyframed-param-property";
import { KeyframeToggle } from "./keyframe-toggle";
import { NumberBox, NumberRow } from "./number-row";

/** What a control needs to show and change one number kept outside a clip's params. */
export function useDeepSetting({ element, trackId, path }: { element: TimelineElement; trackId: string; path: string }) {
	const setting = deepSetting(element, path);
	const { localTime, isPlayheadWithinElementRange } = useElementPlayhead(element);
	const param = setting?.param ?? NOTHING;
	const value = resolveAnimationPathValueAtTime({
		animations: element.animations,
		propertyPath: path,
		localTime,
		fallbackValue: setting?.value ?? 0,
	});
	const keyframed = useKeyframedParamProperty({
		param,
		trackId,
		elementId: element.id,
		animations: element.animations,
		propertyPath: path,
		localTime,
		isPlayheadWithinElementRange,
		resolvedValue: value,
		buildBaseUpdates: ({ value: next }) => setting?.write(Number(next)) ?? {},
	});
	return {
		param,
		value,
		exists: setting !== null,
		onPreview: (next: number) => keyframed.onPreview(next),
		onCommit: keyframed.onCommit,
		diamond: (label: string) => (
			<KeyframeToggle
				isActive={keyframed.isKeyframedAtTime}
				isDisabled={!isPlayheadWithinElementRange}
				title={`Keyframe: ${label}`}
				onToggle={keyframed.toggleKeyframe}
			/>
		),
	};
}

const NOTHING: Setting["param"] = { key: "", label: "", type: "number", default: 0, min: 0, step: 1 };

/** One of those numbers, as a row with its keyframe button. */
export function DeepSetting({
	element,
	trackId,
	path,
	label,
	ends,
}: {
	element: TimelineElement;
	trackId: string;
	path: string;
	label?: string;
	ends?: readonly [number, number];
}) {
	const { param, value, exists, onPreview, onCommit, diamond } = useDeepSetting({ element, trackId, path });
	if (!exists) return null;
	return (
		<NumberRow
			param={param}
			label={label}
			value={value}
			onPreview={onPreview}
			onCommit={onCommit}
			before={diamond(label ?? param.label)}
			ends={ends}
		/>
	);
}

/** Only the box, for two numbers side by side. */
export function DeepSettingBox({
	icon,
	...props
}: {
	element: TimelineElement;
	trackId: string;
	path: string;
	icon: string;
}) {
	const { param, value, exists, onPreview, onCommit } = useDeepSetting(props);
	return exists ? (
		<NumberBox param={param} icon={icon} value={value} onPreview={onPreview} onCommit={onCommit} className="flex-1" />
	) : null;
}

/** The same row for panels that are not the clip settings, and see only the saved clip. */
export function LiveDeepSetting({ element, ...props }: Parameters<typeof DeepSetting>[0]) {
	const { renderElement } = useElementPreview({ trackId: props.trackId, elementId: element.id, fallback: element });
	return <DeepSetting element={renderElement} {...props} />;
}
