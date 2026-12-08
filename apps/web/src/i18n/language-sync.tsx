// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

import { useEffect } from "react";
import { getLanguage, subscribeLanguage } from "./language";
import { setPageArabic } from "./translate-dom";

/** Keeps the page in the chosen interface language. */
export function LanguageSync() {
	useEffect(() => {
		const apply = () => setPageArabic(getLanguage() === "ar");
		apply();
		return subscribeLanguage(apply);
	}, []);
	return null;
}
