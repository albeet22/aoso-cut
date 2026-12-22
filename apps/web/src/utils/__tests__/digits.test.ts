// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import { expect, test } from "bun:test";
import { evaluateMathExpression } from "../math";
import { toLatinDigits } from "../digits";

test("Arabic and Persian digits become the ones number fields read", () => {
	expect(toLatinDigits("٥٠")).toBe("50");
	expect(toLatinDigits("۱۲۳")).toBe("123");
	expect(toLatinDigits("-٣٫٥")).toBe("-3.5");
	expect(toLatinDigits("١٬٢٠٠")).toBe("1200");
	expect(toLatinDigits("٠٠:٠١:٣٠:١٢")).toBe("00:01:30:12");
	expect(toLatinDigits("100+5")).toBe("100+5");
	expect(evaluateMathExpression({ input: toLatinDigits("١٠٠/٤") })).toBe(25);
});
