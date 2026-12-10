import type { Viewport } from "next";
import { ThemeProvider } from "next-themes";
import { IS_ANDROID_APP } from "@/app-target";
import Script from "next/script";
import "./globals.css";
import { Toaster } from "../components/ui/sonner";
import { LanguageSync } from "@/i18n/language-sync";
import { UpdateNotifier } from "@/desktop/components/updates-section";
import { ChangelogNotification } from "@/changelog/components/changelog-notification";
import { TooltipProvider } from "../components/ui/tooltip";
import { baseMetaData } from "./metadata";
import { webEnv } from "@/env/web";
import { Inter } from "next/font/google";

const siteFont = Inter({ subsets: ["latin"] });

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
			<body className={`${siteFont.className} font-sans antialiased`}>
				<ThemeProvider
					attribute="class"
					defaultTheme="system"
					disableTransitionOnChange={true}
				>
					<TooltipProvider>
						<Toaster />
						<LanguageSync />
						<UpdateNotifier />
						{children}
					</TooltipProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
