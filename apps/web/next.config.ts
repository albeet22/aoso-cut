import type { NextConfig } from "next";
import { withBotId } from "botid/next/config";
import { withContentCollections } from "@content-collections/next";

const nextConfig: NextConfig = {
	compiler: {
		removeConsole: process.env.NODE_ENV === "production",
	},
	reactStrictMode: true,
	productionBrowserSourceMaps: true,
	output: "standalone",
	typescript: { ignoreBuildErrors: true },
	images: {
		remotePatterns: [
			{
				protocol: "https",
				hostname: "plus.unsplash.com",
			},
			{
				protocol: "https",
				hostname: "images.unsplash.com",
			},
			{
				protocol: "https",
				hostname: "images.marblecms.com",
			},
			{
				protocol: "https",
				hostname: "lh3.googleusercontent.com",
			},
			{
				protocol: "https",
				hostname: "avatars.githubusercontent.com",
			},
			{
				protocol: "https",
				hostname: "api.iconify.design",
			},
			{
				protocol: "https",
				hostname: "api.simplesvg.com",
			},
			{
				protocol: "https",
				hostname: "api.unisvg.com",
			},
			{
				protocol: "https",
				hostname: "cdn.brandfetch.io",
			},
		],
	},
};

// The Android app ships the editor as static files inside the app (see
// scripts/build-android-web.sh): no server, no image optimiser, no bot check.
const androidConfig: NextConfig = {
	...nextConfig,
	// Messages stay in the app, readable from a computer (chrome://inspect).
	compiler: { removeConsole: false },
	output: "export",
	trailingSlash: true,
	productionBrowserSourceMaps: false,
	images: { ...nextConfig.images, unoptimized: true },
};

export default process.env.NEXT_PUBLIC_AOSO_TARGET === "android"
	? withContentCollections(androidConfig)
	: withContentCollections(withBotId(nextConfig));
