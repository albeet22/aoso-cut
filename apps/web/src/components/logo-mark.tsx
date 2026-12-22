// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useId } from "react";

/** The AOSO CUT mark: the letter takes the text colour, the cut is always saffron. */
export function LogoMark({ className }: { className?: string }) {
	const id = useId();
	return (
		<svg viewBox="0 0 32 32" fill="none" className={className} data-own-lines aria-hidden="true">
			<mask id={id}>
				<path fill="white" d="M0 0h32v32H0z" />
				<path d="M0 23.2 32 10.5" stroke="black" strokeWidth="4.4" />
			</mask>
			<path mask={`url(#${id})`} d="M16 2.5 30 29.5H21.6L16 18.2 10.4 29.5H2L16 2.5Z" fill="currentColor" />
			<path d="M2.6 22.2 29.4 11.5" stroke="var(--mark)" strokeWidth="1.7" />
		</svg>
	);
}
