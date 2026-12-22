// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI

/**
 * Arabic and Persian keyboards type ٠١٢٣ and ۰۱۲۳, with ٫ for the decimal
 * point. Every field that reads a number turns them into the digits it knows.
 */
export function toLatinDigits(text: string): string {
	return text
		.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
		.replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
		.replace(/\u066b/g, ".")
		.replace(/\u066c/g, "")
		.replace(/\u066a/g, "%")
		.replace(/\u2212/g, "-");
}
