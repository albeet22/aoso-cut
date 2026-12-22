// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
"use client";

/** The last resort, when even the page around the app failed: no styles or translation to rely on. */
export default function AppProblem({ error }: { error: Error }) {
	let arabic = true;
	try {
		arabic = localStorage.getItem("aoso-language") !== "en";
	} catch {
		// No storage: Arabic, like the app itself.
	}
	console.error(error);
	return (
		<html lang={arabic ? "ar" : "en"} dir={arabic ? "rtl" : "ltr"}>
			<body
				style={{
					margin: 0,
					minHeight: "100vh",
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
					gap: 16,
					padding: 24,
					textAlign: "center",
					background: "#1d1d1b",
					color: "#eceae4",
					fontFamily: "system-ui, sans-serif",
				}}
			>
				<h1 style={{ fontSize: 18, margin: 0 }}>{arabic ? "توقف التطبيق بسبب خطأ" : "Something stopped the app"}</h1>
				<p style={{ fontSize: 14, margin: 0, opacity: 0.75 }}>
					{arabic
						? "مشاريعك بأمان: تُحفظ على هذا الجهاز أثناء عملك."
						: "Your projects are safe: they are saved on this device as you work."}
				</p>
				<button
					type="button"
					onClick={() => window.location.reload()}
					style={{ border: 0, borderRadius: 8, padding: "10px 20px", background: "#eceae4", color: "#1d1d1b", fontSize: 14, cursor: "pointer" }}
				>
					{arabic ? "افتحه من جديد" : "Open again"}
				</button>
			</body>
		</html>
	);
}
