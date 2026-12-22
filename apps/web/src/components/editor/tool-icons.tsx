// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * The tool icons, drawn for AOSO CUT from things on an editor's desk: a strip
 * of film, a waveform, the bow tie of a dissolve, keyframes on a curve.
 * One 24px grid, one line weight, square ends.
 */

type IconProps = { className?: string };

function Icon({ className, children }: IconProps & { children: React.ReactNode }) {
	return (
		<svg
			viewBox="0 0 24 24"
			width="24"
			height="24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="square"
			strokeLinejoin="miter"
			className={className}
			aria-hidden="true"
		>
			{children}
		</svg>
	);
}

/** A frame of film between its perforations. */
export const MediaToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M3 4.5h18v15H3zM7.5 4.5v15M16.5 4.5v15M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21" />
	</Icon>
);

/** A page laid out and waiting for pictures. */
export const TemplatesToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M4.5 3h15v18h-15zM4.5 13h15M12 13v8" />
	</Icon>
);

export const SoundsToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M3.5 10.5v3M7.75 7v10M12 3.5v17M16.25 8v8M20.5 10.5v3" />
	</Icon>
);

export const TextToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M4.5 7.5V4.5h15v3M12 4.5v15M9 19.5h6" />
	</Icon>
);

export const CaptionsToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M3 4.5h18v15H3zM6.5 15.5h6M15.5 15.5h2M6.5 12h2M11.5 12h6" />
	</Icon>
);

/** A square with one corner peeling off its backing. */
export const StickersToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M4 4h16v10l-6 6H4zM20 14h-6v6" />
	</Icon>
);

/** One frame echoing behind another. */
export const EffectsToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M3.5 3.5h10v10h-10zM17 7v10H7M20.5 10.5v10h-10" />
	</Icon>
);

/** The bow tie that marks a dissolve between two shots. */
export const TransitionsToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M3.5 5v14L12 12zM20.5 5v14L12 12z" />
	</Icon>
);

/** Two keyframes and the curve between them. */
export const AnimationToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M5.5 15l3 3-3 3-3-3zM18.5 3l3 3-3 3-3-3zM8.5 18h1c5 0 1-12 6-12" />
	</Icon>
);

/** Three gels overlapping, the way light mixes. */
export const FiltersToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<circle cx="12" cy="8.5" r="5" />
		<circle cx="8.5" cy="14.5" r="5" />
		<circle cx="15.5" cy="14.5" r="5" />
	</Icon>
);

/** Faders on a desk. */
export const SettingsToolIcon = ({ className }: IconProps) => (
	<Icon className={className}>
		<path d="M6 3.5v7M6 14.5v6M12 3.5v2M12 9.5v11M18 3.5v10M18 17.5v3M3.5 10.5h5v4h-5zM9.5 5.5h5v4h-5zM15.5 13.5h5v4h-5z" />
	</Icon>
);

/** Solid transport buttons, like the ones on a deck. */
export const PlaySolidIcon = ({ className }: IconProps) => (
	<svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
		<path d="M6.5 3.5v17L20.5 12z" />
	</svg>
);

export const PauseSolidIcon = ({ className }: IconProps) => (
	<svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
		<path d="M6 4h4.25v16H6zM13.75 4H18v16h-4.25z" />
	</svg>
);
