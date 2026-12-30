import type { Viewport } from "next";
import { ThemeProvider } from "next-themes";
import { IS_ANDROID_APP } from "@/app-target";
import Script from "next/script";
import "./globals.css";
import { Toaster } from "../components/ui/sonner";
import { PhoneBars } from "@/android/bars";
import { LanguageSync } from "@/i18n/language-sync";
import { UpdateNotifier } from "@/desktop/components/updates-section";
import { TooltipProvider } from "../components/ui/tooltip";
import { baseMetaData } from "./metadata";
import { IBM_Plex_Sans_Arabic } from "next/font/google";

/** Arabic and Latin drawn as one family, so mixed lines keep one voice. */
const uiFont = IBM_Plex_Sans_Arabic({
	subsets: ["arabic", "latin"],
	weight: ["400", "500", "600", "700"],
	variable: "--font-ui",
});

export const metadata = baseMetaData;

/** Phones: fit the screen; the Android app also keeps the page from zooming (the editor has its own zoom). */
export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	viewportFit: "cover",
	...(IS_ANDROID_APP ? { maximumScale: 1, userScalable: false } : {}),
};


export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				{process.env.NODE_ENV === "development" && (
					<>
						<Script
							src="//unpkg.com/react-scan/dist/auto.global.js"
							crossOrigin="anonymous"
							strategy="beforeInteractive"
						/>
					</>
				)}
			</head>
			<body className={`${uiFont.variable} font-sans antialiased`}>
				<ThemeProvider
					attribute="class"
					defaultTheme="dark"
					disableTransitionOnChange={true}
				>
					<TooltipProvider>
						<Toaster />
						<LanguageSync />
						<PhoneBars />
						<UpdateNotifier />
						{children}
					</TooltipProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
