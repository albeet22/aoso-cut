// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/** Phone layout choices that stay between visits. */
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface PhoneUi {
	/** The row of timeline tools (split, freeze, mixer, zoom…), hidden by default to give the timeline room. */
	timelineTools: boolean;
	setTimelineTools: (on: boolean) => void;
}

export const usePhoneUi = create<PhoneUi>()(
	persist((set) => ({ timelineTools: false, setTimelineTools: (on) => set({ timelineTools: on }) }), { name: "aoso-phone-ui" }),
);

/** True on the phone layout (the same width the rest of the app uses). */
export function isPhoneWidth(): boolean {
	return typeof window !== "undefined" && window.matchMedia("(max-width: 820px)").matches;
}

const PHONE_QUERY = "(max-width: 820px)";

function subscribePhone(listener: () => void): () => void {
	const query = window.matchMedia(PHONE_QUERY);
	query.addEventListener("change", listener);
	return () => query.removeEventListener("change", listener);
}

/** Whether the phone layout is showing; follows the window as it changes size. */
export function useIsPhone(): boolean {
	return useSyncExternalStore(subscribePhone, isPhoneWidth, () => false);
}
