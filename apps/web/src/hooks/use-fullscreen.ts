import { useCallback, useEffect, useRef, useState } from "react";
import { useBackButton } from "@/android/back";
import { getAndroid } from "@/android/bridge";
import { useIsPhone } from "@/utils/phone";

/**
 * Full screen for the preview. On a computer the browser does it. On a phone
 * the preview fills the page itself (`fills`), because the Android app has no
 * full screen for web pages; the app then hides its bars and turns the screen
 * for a wide video.
 */
export function useFullscreen({
	containerRef,
	wide,
}: {
	containerRef: React.RefObject<HTMLElement | null>;
	/** The video is wider than it is tall. */
	wide: boolean;
}) {
	const phone = useIsPhone();
	const [fills, setFills] = useState(false);
	const wideRef = useRef(wide);
	wideRef.current = wide;

	useEffect(() => {
		if (!fills) return;
		void getAndroid()?.hold?.({ way: wideRef.current ? "sideways" : "upright", full: true });
		if (!getAndroid()) {
			// A phone's browser can also put its own bars away; not all allow it.
			void document.documentElement.requestFullscreen?.().catch(() => undefined);
		}
		return () => {
			void getAndroid()?.hold?.({ way: "upright", full: false });
			if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
		};
	}, [fills]);

	useBackButton(() => {
		if (!fills) return false;
		setFills(false);
		return true;
	}, 5);

	const toggleFullscreen = useCallback(() => {
		if (phone || fills) {
			setFills((on) => !on);
			return;
		}
		if (!containerRef.current) return;
		if (document.fullscreenElement) void document.exitFullscreen();
		else void containerRef.current.requestFullscreen();
	}, [containerRef, phone, fills]);

	return { fills, toggleFullscreen };
}
