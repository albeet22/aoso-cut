"use client";

import { resolveAnimationPathValueAtTime } from "@/animation";
import { Section, SectionContent, SectionFields } from "@/components/section";
import { useElementPlayhead } from "@/components/editor/panels/properties/hooks/use-element-playhead";
import { useKeyframedParamProperty } from "@/components/editor/panels/properties/hooks/use-keyframed-param-property";
import { PropertyParamField } from "@/components/editor/panels/properties/components/property-param-field";
import {
	getElementParam,
	readElementParamValue,
	writeElementParamValue,
	type ElementParamDefinition,
} from "@/params/registry";
import type { TimelineElement } from "@/timeline";

/** The settings with these names, one under the other. */
export function ElementParamsTab({
	element,
	trackId,
	paramKeys,
	sectionKey,
}: {
	element: TimelineElement;
	trackId: string;
	paramKeys: readonly string[];
	sectionKey: string;
}) {
	return (
		<Section sectionKey={`${element.id}:${sectionKey}`}>
			<SectionContent className="pt-4">
				<SectionFields>
					{paramKeys.map((key) => (
						<ElementSetting key={key} element={element} trackId={trackId} name={key} />
					))}
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

/** One setting of a clip, by its name in the registry. */
export function ElementSetting({
	name,
	...props
}: {
	element: TimelineElement;
	trackId: string;
	name: string;
	/** Another name, where the heading above already says half of it. */
	label?: string;
	/** Other ends for a number's slider. */
	ends?: readonly [number, number];
}) {
	const { element } = props;
	const param = getElementParam({ element, key: name });
	if (!param) return null;
	const isWanted = (param.dependencies ?? []).every((dependency) => {
		const other = getElementParam({ element, key: dependency.param });
		return other !== null && readElementParamValue({ element, param: other }) === dependency.equals;
	});
	return isWanted ? <ElementParamField param={param} {...props} /> : null;
}

function ElementParamField({
	element,
	trackId,
	param,
	label,
	ends,
}: {
	element: TimelineElement;
	trackId: string;
	param: ElementParamDefinition;
	label?: string;
	ends?: readonly [number, number];
}) {
	const { localTime, isPlayheadWithinElementRange } = useElementPlayhead({
		startTime: element.startTime,
		duration: element.duration,
	});
	const resolvedValue = resolveAnimationPathValueAtTime({
		animations: element.animations,
		propertyPath: param.key,
		localTime,
		fallbackValue: readElementParamValue({ element, param }) ?? param.default,
	});
	const animatedParam = useKeyframedParamProperty({
		param,
		trackId,
		elementId: element.id,
		animations: element.animations,
		propertyPath: param.key,
		localTime,
		isPlayheadWithinElementRange,
		resolvedValue,
		buildBaseUpdates: ({ value }) =>
			writeElementParamValue({ element, param, value }),
	});

	return (
		<PropertyParamField
			param={param}
			label={label}
			ends={ends}
			value={resolvedValue}
			onPreview={animatedParam.onPreview}
			onCommit={animatedParam.onCommit}
			keyframe={
				param.keyframable === false
					? undefined
					: {
							isActive: animatedParam.isKeyframedAtTime,
							isDisabled: !isPlayheadWithinElementRange,
							onToggle: animatedParam.toggleKeyframe,
						}
			}
		/>
	);
}
